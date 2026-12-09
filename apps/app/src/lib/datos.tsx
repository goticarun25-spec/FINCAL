import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { todayInTimeZone } from "@fincal/engine";
import { IndexedDbStore, PendingChangesError, Repository, SqliteStore, Synchronizer, generarOcurrencias, supabaseTransport, uuidv7, type LocalStore, type SyncReport } from "@fincal/data";
import { esNativa, plataforma } from "./nativo.ts";
import { supabase } from "./supabase.ts";
import { useSesion } from "./auth.tsx";
import { VERSION_TERMINOS } from "./config.ts";

export interface EstadoDatos {
  listo: boolean;
  repo: Repository | null;
  sincronizando: boolean;
  ultimaSincronizacion: number | null;
  pendientes: number;
  error: string | null;
  sincronizar: () => Promise<void>;
  /** Cambia cada vez que la base local cambia (sincronización o cambio del usuario). */
  version: number;
  /** Avisa que la app escribió en la base local: recalcula pantallas y sincroniza. */
  cambio: () => void;
  /** La base de este dispositivo ya recibió datos del servidor al menos una vez. */
  sincronizadoAlgunaVez: boolean;
  /** Modo de demostración: datos de ejemplo en memoria, que no se guardan ni se envían. */
  demo: boolean;
  setDemo: (activo: boolean) => void;
  /** Cierra la sesión. Si hay cambios sin enviar y no se aceptó descartarlos, lanza PendingChangesError. */
  cerrarSesion: (descartarPendientes: boolean) => Promise<void>;
}

const Contexto = createContext<EstadoDatos | null>(null);
const CLAVE_DISPOSITIVO = "fincal.dispositivo";

/** Identificador de este navegador (no es un dato personal: sirve para las reglas de conflicto). */
function idDispositivo(): string {
  try {
    const guardado = localStorage.getItem(CLAVE_DISPOSITIVO);
    if (guardado) return guardado;
    const nuevo = `${esNativa() ? plataforma() : "web"}-${uuidv7(Date.now()).slice(-12)}`;
    localStorage.setItem(CLAVE_DISPOSITIVO, nuevo);
    return nuevo;
  } catch {
    return `web-${uuidv7(Date.now()).slice(-12)}`;
  }
}

export function DatosProvider({ children }: { children: ReactNode }) {
  const { session } = useSesion();
  const userId = session?.user.id ?? null;
  const [repo, setRepo] = useState<Repository | null>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [ultima, setUltima] = useState<number | null>(null);
  const [pendientes, setPendientes] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const sync = useRef<Synchronizer | null>(null);
  const enCurso = useRef(false);
  const otraVez = useRef(false);
  const sincronizarRef = useRef<() => Promise<void>>(async () => {});
  const [version, setVersion] = useState(0);
  const [demo, setDemo] = useState(false);

  // Abre la base local de este usuario (una por usuario) y el sincronizador.
  useEffect(() => {
    if (!userId) {
      setRepo(null);
      sync.current = null;
      return;
    }
    let vivo = true;
    // E34: en Android e iOS, SQLite cifrado; en el navegador, IndexedDB. Mismo contrato.
    const abrir: Promise<LocalStore> = esNativa()
      ? import("./sqliteNativo.ts").then(({ fabricaNativa }) => SqliteStore.open(fabricaNativa, userId, idDispositivo()))
      : IndexedDbStore.open(indexedDB, userId, idDispositivo());
    abrir.then(async (store) => {
      if (!vivo) return;
      const r = new Repository(store);
      // Registra la aceptación de términos hecha al crear la cuenta con correo.
      const meta = session?.user.user_metadata as { terms_version?: string; terms_accepted_at?: string } | undefined;
      if (meta?.terms_version && meta.terms_accepted_at && !r.get("profiles", userId)?.terms_accepted_at) {
        await r.upsert("profiles", userId, { terms_version: meta.terms_version, terms_accepted_at: meta.terms_accepted_at });
      }
      sync.current = new Synchronizer(r, supabaseTransport(supabase));
      setPendientes(r.pendingCount());
      setRepo(r);
    }).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    return () => {
      vivo = false;
    };
  }, [userId]);

  const sincronizar = useCallback(async () => {
    const s = sync.current;
    if (!s || !repo) return;
    // Una sincronización a la vez; si llega otro pedido mientras tanto, se repite al terminar.
    if (enCurso.current) {
      otraVez.current = true;
      return;
    }
    enCurso.current = true;
    setSincronizando(true);
    try {
      const reporte: SyncReport = await s.sync();
      if (reporte.accountDeleted) {
        await supabase.auth.signOut({ scope: "local" });
        return;
      }
      setError(reporte.error ?? null);
      if (!reporte.error) setUltima(Date.now());
      if (reporte.pulled > 0 || reporte.pushed > 0) setVersion((v) => v + 1);
      // R13: con la base al día, se guardan las ocurrencias de los fijos (próximos 12 meses) y se envían.
      if (!reporte.error) {
        const zona = String(repo.get("profiles", repo.store.read((st) => st.meta.userId))?.time_zone ?? "America/Lima");
        const generado = await generarOcurrencias(repo, todayInTimeZone(zona, new Date()));
        if (generado.reglas > 0) {
          setVersion((v) => v + 1);
          await s.sync();
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      enCurso.current = false;
      setPendientes(repo.pendingCount());
      setSincronizando(false);
      if (otraVez.current) {
        otraVez.current = false;
        queueMicrotask(() => void sincronizarRef.current());
      }
    }
  }, [repo]);
  sincronizarRef.current = sincronizar;

  // Sincroniza al abrir, al volver la conexión, al volver a la pestaña y cada minuto.
  useEffect(() => {
    if (!repo) return;
    void sincronizar();
    const alVolver = () => {
      if (document.visibilityState === "visible") void sincronizar();
    };
    const online = () => void sincronizar();
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", alVolver);
    const reloj = window.setInterval(() => void sincronizar(), 60_000);
    return () => {
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", alVolver);
      window.clearInterval(reloj);
    };
  }, [repo, sincronizar]);

  const cerrarSesion = async (descartarPendientes: boolean) => {
    setDemo(false);
    if (repo) {
      if (repo.pendingCount() > 0 && !descartarPendientes) throw new PendingChangesError(repo.pendingCount());
      await repo.signOut({ discardPending: true });
    }
    await supabase.auth.signOut();
  };

  const cambio = () => {
    setVersion((v) => v + 1);
    if (repo) setPendientes(repo.pendingCount());
    void sincronizar();
  };
  const sincronizadoAlgunaVez = repo ? repo.store.read((st) => st.meta.lastPulledRev > 0) : false;

  return (
    <Contexto.Provider value={{ listo: repo !== null, repo, sincronizando, ultimaSincronizacion: ultima, pendientes, error, sincronizar, cerrarSesion, version, cambio, sincronizadoAlgunaVez, demo, setDemo }}>
      {children}
    </Contexto.Provider>
  );
}

export function useDatos(): EstadoDatos {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("useDatos fuera de DatosProvider");
  return valor;
}

export { VERSION_TERMINOS };
