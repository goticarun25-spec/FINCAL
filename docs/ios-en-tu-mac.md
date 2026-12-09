# FINCAL en tu iPhone, desde tu Mac (paso 9.5)

Sirve para probar la app nativa en tu propio iPhone con tu Apple ID gratuito (E35). No publica nada
en la App Store. Xcode está en inglés: los nombres de botones y menús van tal cual aparecen.

## Una sola vez

1. Instala **Xcode** desde la **App Store** de tu Mac (gratis; pesa bastante y tarda).
2. Ábrelo una vez y acepta la licencia. Si pregunta qué plataformas instalar, marca **iOS**.
3. En Xcode: menú **Xcode → Settings… → Accounts** → botón **+** → **Apple ID** → entra con tu
   Apple ID. Aparecerá un equipo **(Personal Team)** con tu nombre.
4. En tu iPhone: **Settings → Privacy & Security → Developer Mode → On** (el iPhone se reinicia).

## Cada vez que quieras una versión nueva

1. En GitHub, abre tu repositorio → pestaña **Actions** → la última ejecución de **CI** de la
   rama → abajo, en **Artifacts**, descarga **FINCAL-ios-xcode** y descomprímelo.
2. Dentro, abre `apps/app/ios/App/App.xcodeproj` (doble clic: se abre en Xcode). La primera vez
   Xcode descarga Capacitor (abajo dice **Resolving Package Graph**); espera a que termine.
3. A la izquierda, toca **App** (el ícono azul de arriba) → pestaña **Signing & Capabilities**:
   - **Team**: elige tu **(Personal Team)**.
   - Si aparece un error con el **Bundle Identifier**, cámbialo a `pe.fincal.app.` seguido de
     tu nombre sin espacios (por ejemplo `pe.fincal.app.carlos`). Es solo para tu prueba.
4. Conecta el iPhone por cable y desbloquéalo. Arriba, al centro, elige tu iPhone como destino.
5. Toca **▶** (o **Product → Run**). La primera vez el iPhone dirá que el desarrollador no es de
   confianza: en el iPhone ve a **Settings → General → VPN & Device Management**, toca tu Apple ID
   y **Trust**. Vuelve a tocar **▶** en Xcode.

Con el Apple ID gratuito la app deja de abrir a los 7 días: se vuelve a instalar con el paso 5.
