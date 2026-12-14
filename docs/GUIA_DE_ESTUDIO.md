# Guía de estudio del código de CarWeb

> Guía para explicar y defender CarWeb en la presentación final. Describe el código de la rama `cleanup/final-delivery` después de la limpieza del 2026-12-13: el SQL vive en los servicios del backend, los tipos en `models/`, las validaciones usan `express-validator` y solo quedan las pruebas principales del backend. Incluye el **Flujo 6** (registro, contrato y aprobación) y el mínimo del Flujo 5. Todas las rutas de archivo son relativas a la raíz del repositorio (`CarWeb_repository/`); dentro de una misma sección, las rutas cortas (`services/…`, `validators/…`) son de `CarWebCode/backend/src/` o de `CarWebCode/frontend/src/app/`, según la capa.

> **Aviso importante antes de estudiar:** si ya tenías el proyecto, después del `git pull` corre `npm install` en `backend` y en `frontend`, y aplica en tu base `carweb` las migraciones que te falten: `004_flow4_payment_method.sql`, `005_login_lockout.sql` y `006_flow6_closing.sql`. El `README.md` explica cómo saber cuáles te faltan. Lee también la [sección 13](#13-diferencias-entre-la-documentación-y-el-código) para no prometer algo que el código no hace.

---

## 0. Cómo usar esta guía

La guía va de lo general a lo particular: primero el proyecto completo, luego cómo viaja una petición, después las tecnologías, la arquitectura, la base de datos, los flujos y al final cada librería y función. Cada pieza importante tiene una **ficha** con las mismas 6 preguntas: qué es, qué hace en CarWeb, cómo funciona, dónde se usa, qué pasa si se borra y cómo se haría en otra tecnología. Las fichas incluyen un fragmento real del código y un ejemplo mínimo en otra tecnología. Si tienes poco tiempo, lee la [sección 12](#12-repaso-de-una-página-para-antes-de-presentar), que es el repaso rápido, y la [sección 13](#13-diferencias-entre-la-documentación-y-el-código), para no prometer algo que el código no hace.

**Índice**

- [0. Cómo usar esta guía](#0-cómo-usar-esta-guía)
- [1. El proyecto en una página](#1-el-proyecto-en-una-página)
- [2. Cómo funciona de punta a punta](#2-cómo-funciona-de-punta-a-punta)
- [3. Tecnologías](#3-tecnologías)
- [4. Arquitectura](#4-arquitectura)
- [5. Base de datos](#5-base-de-datos)
- [6. Flujos funcionales](#6-flujos-funcionales)
  - [6.1 Flujo 1: acceso del personal y catálogo](#61-flujo-1-acceso-del-personal-y-catálogo)
  - [6.2 Flujo 2: inventario completo](#62-flujo-2-inventario-completo)
  - [6.3 Flujo 3: citas](#63-flujo-3-citas)
  - [6.4 Flujo 4: solicitud de compra-venta y precio](#64-flujo-4-solicitud-de-compra-venta-y-precio)
  - [6.5 Flujo 5: atención en la agencia](#65-flujo-5-atención-en-la-agencia)
  - [6.6 Flujo 6: cierre de la operación](#66-flujo-6-cierre-de-la-operación)
  - [6.7 Flujo 7: refacciones, recibos e ingresos](#67-flujo-7-refacciones-recibos-e-ingresos)
- [7. Librerías](#7-librerías)
- [8. Funciones y módulos](#8-funciones-y-módulos)
- [9. Seguridad](#9-seguridad)
- [10. Pruebas](#10-pruebas)
- [11. Glosario](#11-glosario)
- [12. Repaso de una página para antes de presentar](#12-repaso-de-una-página-para-antes-de-presentar)
- [13. Diferencias entre la documentación y el código](#13-diferencias-entre-la-documentación-y-el-código)

---

## 1. El proyecto en una página

CarWeb es un sistema web para una sola agencia de autos usados: muestra el catálogo, recibe citas de clientes y ayuda al personal a administrar inventario, citas, pruebas de manejo y refacciones.

### Qué problema resuelve y para quién

Una agencia pequeña necesita publicar sus autos, recibir citas sin llamadas telefónicas y llevar un control confiable del inventario. CarWeb resuelve eso con un sitio público para clientes y un portal interno para el personal. El cliente **no crea cuenta**: deja sus datos en la cita y recibe un enlace secreto (con un *token*) para ver, mover o cancelar su cita. Solo el personal inicia sesión.

### Actores y qué puede hacer cada uno

| Acción | Cliente (sin cuenta) | Empleado | Gerente |
| --- | --- | --- | --- |
| Ver catálogo, detalle y buscar por marca o modelo | Sí | Sí | Sí |
| Agendar cita (ver auto, prueba de manejo, compra, evaluación de venta) | Sí | — | — |
| Ver, mover o cancelar su cita con el enlace del token | Sí | — | — |
| Ver el desglose del precio y apartar un auto 72 horas para comprarlo | Sí | — | — |
| Ofrecer su auto en venta y pedir estimación | Sí | — | — |
| Ver y cancelar su solicitud de compra o venta con el enlace | Sí | — | — |
| Ver la lista de operaciones y cada una completa, con los datos del cliente | — | Sí | Sí |
| Marcar la cita como atendida, revisar documentos y registrar la inspección | — | Sí | Sí |
| Registrar la operación (precio, pago y contrato en PDF), cancelarla y ver o regenerar el contrato | — | Sí | Sí |
| Aprobar, rechazar o devolver una operación | — | — | Sí |
| Ver catálogo de refacciones | Sí | Sí | Sí |
| Iniciar sesión y editar su propio perfil | — | Sí | Sí |
| Confirmar, rechazar, cancelar y reprogramar citas | — | Sí | Sí |
| Agendar pruebas de manejo | — | Sí | Sí (la pantalla lo permite) |
| Registrar entrada o salida de refacciones | — | No: la ruta lo deja entrar, pero la base lo rechaza (ver 6.2) | Sí |
| Alta, edición, precio y baja de autos del inventario | — | — | Sí |
| Alta de refacciones | — | — | Sí |
| Alta, edición y baja de personal | — | — | Sí |
| Consultar tablas de la base (citas, operaciones, recibos…) | — | — | Sí (solo lectura) |

### Funciones principales del sistema

1. Catálogo público paginado (20 autos por página) con búsqueda por marca o modelo.
2. Detalle de cada auto con fotos, precio y aviso si ya no está disponible.
3. Inicio de sesión del personal con contraseña cifrada (bcrypt), token JWT de 8 horas y bloqueo de 15 minutos tras 3 intentos fallidos.
4. Agenda de citas con reglas de horario (lunes a viernes 9–17 h, sábado 9–15 h, domingo cerrado).
5. Autoservicio del cliente: ver, mover y cancelar su cita con un enlace con token.
6. Bandeja del personal para confirmar, rechazar, cancelar y reprogramar citas.
7. Motor de precios con desglose (kilometraje, llantas, cargos y descuentos según la forma de pago).
8. Solicitud de compra que aparta el auto 72 horas, y oferta de venta del auto del cliente con estimación y de 3 a 10 fotos.
9. Programación de pruebas de manejo sin traslapes para el mismo auto.
10. Inventario de autos para el gerente: alta, edición, cambio de precio y baja lógica.
11. Catálogo y alta de refacciones, administración de personal y tablas de consulta para el gerente.
12. Tarea automática cada 5 minutos que cancela las reservas vencidas y regresa el auto al catálogo.
13. Registro de la operación con lista de requisitos, precio final, pago y contrato en PDF con número consecutivo (`CT-2026-0003`).
14. Aprobación, rechazo o devolución por el Gerente; al aprobar, en una sola transacción, cambia el estado del auto, registra el movimiento de inventario y crea el recibo (`RC-2026-0003`).

### Ciclo de vida de un auto

El diagrama muestra el camino de un auto que la agencia vende y el de un auto que ofrece un cliente. Todos los pasos ya tienen código.

```mermaid
flowchart LR
    A["Alta en inventario<br/>POST /cars/createCar"] --> B["Catálogo público<br/>status Available"]
    B --> C["Cita del cliente<br/>POST /appointments"]
    C --> D["Prueba de manejo<br/>POST /test-drives"]
    B --> R["Solicitud de compra<br/>POST /purchase-requests<br/>status Reserved 72 h"]
    R -. "vence a las 72 h" .-> B
    S["Cliente ofrece su auto<br/>POST /sale-offers<br/>status Pending evaluation"] --> E
    R --> E["Inspección y documentos<br/>(mínimo del Flujo 5)"]
    E --> F["Registro y contrato PDF<br/>POST /trades/:id/register<br/>Pending approval"]
    F -. "devuelta con comentarios" .-> E
    F --> G["Decisión del gerente<br/>approve o reject"]
    G -- "compra aprobada" --> H["Vendido<br/>status Sold"]
    G -- "venta aprobada, con salePrice" --> B
    G -- "venta aprobada, solo refacciones" --> P["status Spare parts"]
    G -. "compra rechazada" .-> B
    G -. "venta rechazada" .-> X["Pending evaluation<br/>Out of stock"]
```

> **Para la presentación:** di "el cliente no tiene cuenta; su identidad es un token secreto que solo él tiene, y en la base guardamos únicamente su hash SHA-256".

---

## 2. Cómo funciona de punta a punta

Una acción en la pantalla viaja así: componente de Angular → servicio de Angular → petición HTTP (el interceptor agrega el token si hay sesión) → Express (ruta → middleware → validador → controlador → servicio) → MySQL, y la respuesta regresa por el mismo camino. El servicio del backend contiene la lógica y también el SQL: no hay una capa de repositorios.

### Recorrido de una petición real: agendar una cita

1. **Componente.** En `/cars/:id`, el cliente pulsa "Schedule appointment" (`CarWebCode/frontend/src/app/pages/car-detail/car-detail.component.html:47`). Se abre `AppointmentModalComponent`.
2. **Validación en el navegador.** El modal valida nombre, teléfono (`PHONE_PATTERN`), correo, fecha futura, máximo 30 días y horario de atención con `isBusinessHours` de `utils/datetime.ts` (`components/appointment-modal/appointment-modal.component.ts:77-112`). Si todo está bien, emite el evento `submitted`.
3. **Servicio de Angular.** `CarDetailComponent.submitAppointment` agrega el `carId` y llama a `AppointmentService.createAppointment` (`pages/car-detail/car-detail.component.ts:82`).
4. **HTTP.** `HttpClient` hace `POST /api/v1/appointments` (`services/appointment.service.ts:30`). El interceptor `authInterceptor` (`services/auth.service.ts:59-62`) solo agrega el token si hay sesión; esta ruta es pública y no lo necesita.
5. **Proxy de desarrollo.** `ng serve` reenvía `/api` a `http://localhost:3000` (`CarWebCode/frontend/proxy.conf.json`).
6. **Express.** `express.json()` convierte el cuerpo en objeto (`CarWebCode/backend/src/server.ts:18`). El router `/api/v1` (`routes/index.ts:17`) entrega la petición a `appointment.routes.ts`, que la pasa por las reglas `createAppointmentRules` y después a `createAppointment` del controlador (`routes/appointment.routes.ts:8`).
7. **Validador.** `createAppointmentRules` (`validators/appointment.validators.ts:9-18`) es una lista de cadenas de `express-validator`: nombre, teléfono, correo, tipo de cita, `carId` y fecha (futura, a 30 días como máximo y en horario). La última pieza, `validate` (`middlewares/validate.ts`), responde `400` con el primer error.
8. **Controlador.** `createAppointment` (`controllers/appointment.controller.ts:5-9`) toma solo los campos validados con `matchedData(req)` y llama al servicio.
9. **Servicio.** `createAppointment` (`services/appointment.service.ts:14-37`) genera un token aleatorio de 32 bytes y su hash SHA-256 con `createManageToken` (`utils/manageToken.ts:12-15`). Luego abre una **transacción** con `withTransaction`, bloquea la fila del auto con `FOR UPDATE`, revisa que el auto esté `Available` e inserta la cita. Si el cliente ya tiene una cita a esa hora, la llave `UNIQUE (client_email, appointment_datetime)` la rechaza y el servicio responde `409`.
10. **Respuesta.** El controlador responde `201` con `appointmentId` y el `manageToken` en claro (única vez que se ve). La pantalla muestra el enlace "Manage your appointment" (`car-detail.component.html:64`).

```mermaid
sequenceDiagram
    actor Cliente
    participant Modal as AppointmentModalComponent
    participant Det as CarDetailComponent
    participant FSvc as AppointmentService (Angular)
    participant API as Express /api/v1/appointments
    participant Val as createAppointmentRules + validate
    participant Ctl as appointment.controller
    participant Svc as appointment.service (backend)
    participant DB as MySQL

    Cliente->>Modal: llena el formulario
    Modal->>Det: submitted(datos)
    Det->>FSvc: createAppointment(datos + carId)
    FSvc->>API: POST /api/v1/appointments
    API->>Val: reglas de express-validator
    Val-->>API: error 400 o next()
    API->>Ctl: createAppointment(req, res)
    Ctl->>Svc: createAppointment(matchedData(req))
    Svc->>Svc: token aleatorio y hash SHA-256
    Svc->>DB: BEGIN y SELECT car FOR UPDATE
    Svc->>DB: INSERT INTO appointments
    Svc->>DB: COMMIT
    Svc-->>Ctl: appointmentId, status, manageToken
    Ctl-->>FSvc: 201 JSON
    FSvc-->>Det: respuesta
    Det-->>Cliente: mensaje y enlace para administrar la cita
```

El **inicio de sesión** sigue el mismo camino: `LoginComponent` → `AuthService.login` → `UserService.login` (Angular) → `POST /api/v1/users/login` → `loginRules` → `login` del controlador → `login` de `services/user.service.ts:32-68`. El servicio revisa el bloqueo, compara la contraseña con bcrypt y firma un JWT, que `AuthService` guarda en `sessionStorage` bajo la clave `carweb.session` (`services/auth.service.ts:41-46`).

### Cómo se arranca el proyecto en local

| Paso | Comando o acción | Detalle |
| --- | --- | --- |
| 1. Requisitos | Node.js 22+, MySQL 8.0.16+ | XAMPP/MariaDB no sirve: el esquema usa la intercalación `utf8mb4_0900_ai_ci`, que solo existe en MySQL 8 (`README.md`). |
| 2. Base de datos | Ejecutar completos `CarWebCode/sql/schema.sql` y luego `CarWebCode/sql/seed.sql` | En Workbench, con Ctrl + Shift + Enter. `schema.sql` crea la base `carweb`. El seed crea 2 usuarios del personal (1 Gerente y 1 Empleado), 50 autos, 10 citas de 4 clientes y 3 operaciones; la contraseña de desarrollo está en `README.md`. Si tu base se creó con un `schema.sql` anterior, corre en orden las migraciones de `CarWebCode/sql/migrations/` (`004_…`, `005_…` y `006_…`); sin ellas, la compra, el login o el registro de operaciones responden 500. |
| 3. Backend | `cd CarWebCode/backend`, `npm install`, copiar `.env.example` a `.env`, `npm run dev` | `npm run dev` usa `tsx --watch src/app.ts`. Al arrancar, `app.ts` hace `SELECT 1` para comprobar MySQL; si falla, el proceso termina. Debe aparecer `server running on port: 3000`. |
| 4. Frontend | `cd CarWebCode/frontend`, `npm install`, `npm start` | Abre `http://localhost:4200`. El backend debe estar encendido. |
| 5. Pruebas | `npm test` en `backend` | Son 21 pruebas sin MySQL. En Windows, corre Vitest desde PowerShell con la ruta `D:\...`; desde Git Bash con `/d/...` las suites fallan. El frontend no tiene pruebas: se revisa con `ng build`. |

**Variables de entorno del backend** (archivo `CarWebCode/backend/.env`, ignorado por Git; aquí solo los nombres):

| Variable | Para qué | Dónde se lee |
| --- | --- | --- |
| `PORT` | Puerto del servidor Express | `src/app.ts:9` |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Conexión a MySQL | `src/conf/dbConnection.ts:5` |
| `JWT_SECRET` | Clave para firmar y verificar los JWT (obligatoria) | `services/user.service.ts:63`, `middlewares/auth.middleware.ts:15` |
| `FRONTEND_ORIGIN` (opcional) | Único origen que puede leer la API desde el navegador (CORS); por defecto `http://localhost:4200` | `src/server.ts:14` |
| `FRONTEND_URL` (opcional) | Base del enlace "administrar mi cita" que va en los correos; por defecto `http://localhost:4200` | `src/utils/manageToken.ts:19` |
| `PHOTOS_FOLDER` (opcional) | Carpeta de las fotos de las ofertas; por defecto `uploads/cars` | `src/utils/photo.util.ts:6` |
| `STORAGE_FOLDER` (opcional) | Carpeta privada de los contratos en PDF; por defecto `storage` (ignorada por Git) | `src/services/contract.service.ts:16` |
| `AGENCY_NAME`, `AGENCY_ADDRESS`, `AGENCY_PHONE` (opcionales) | Datos de la agencia que se imprimen en el contrato; tienen valores por defecto | `src/config/agency.ts:5-9` |
| `NODE_ENV` | Con `test` (lo pone Vitest) no arranca la tarea de 72 h y se apagan los límites de peticiones | `src/app.ts:17`, `src/middlewares/rateLimit.ts:4` |

> **Cuidado:** sin `JWT_SECRET`, `POST /users/login` responde 500 ("Internal server error") y nadie del personal puede entrar. Genera una con `node -e "console.log(require('node:crypto').randomBytes(64).toString('hex'))"` (lo explica el `README.md`) y nunca la subas a Git.

---
## 3. Tecnologías

CarWeb usa TypeScript de punta a punta: Angular en el navegador, Node.js con Express en el servidor y MySQL como base de datos.

| Tecnología | Versión (archivo) | Capa | Para qué se usa en CarWeb |
| --- | --- | --- | --- |
| Angular | `^22.2.0` (`frontend/package.json`) | Frontend | Páginas, componentes, rutas, formularios y llamadas HTTP. |
| Angular SSR | `@angular/ssr ^22.2.4` | Frontend (servidor) | Prerenderiza la página de inicio; el resto se renderiza en el navegador. |
| TypeScript | `~6.0.2` frontend, `^7.0.2` backend | Ambas | Lenguaje con tipos para todo el código. |
| Tailwind CSS | `^4.3.5` (`tailwindcss`, `@tailwindcss/postcss`) | Frontend | Estilos con clases utilitarias y tema de colores CarWeb. |
| Font Awesome | `^6.7.2` | Frontend | Íconos (`fa-car-side`, `fa-users`…), cargados como CSS en `angular.json`. |
| RxJS | `~7.8.0` | Frontend | Observables de las peticiones HTTP. |
| Node.js | 22 o superior (`README.md`) | Backend | Entorno que ejecuta el servidor. |
| Express | `^5.3.0` backend, `^5.1.0` frontend | Backend y servidor SSR | API REST `/api/v1` y servidor de la app Angular compilada. |
| MySQL | 8.0.16 o superior (`schema.sql:3`) | Base de datos | 16 tablas con llaves foráneas, CHECK, triggers y columna generada. |
| mysql2 | `^3.24.6` | Backend | Driver y *pool* de conexiones; todas las consultas SQL. |
| express-validator | `^7.3.2` | Backend | Reglas de validación de cada ruta (`validators/`). |
| JWT (`jsonwebtoken`) | `^9.0.3` | Backend | Token de sesión del personal (8 horas). |
| bcryptjs | `^3.0.3` | Backend | Hash de contraseñas del personal. |
| helmet | `^8.3.0` | Backend | Cabeceras HTTP de seguridad en todas las respuestas. |
| express-rate-limit | `^8.7.5` | Backend | Límite de peticiones por IP en el login, las compras y las ofertas. |
| pdfkit | `^0.21.0` | Backend | Genera el contrato en PDF. |
| Vitest | `^5.0.5` | Pruebas | 21 pruebas del backend en 5 archivos, sin MySQL. El frontend no tiene pruebas. |
| Supertest | `^7.3.1` | Pruebas | Simula peticiones HTTP a Express en las pruebas. |
| Git y GitHub | — | Herramienta | Control de versiones (ramas por historia de usuario y *pull requests*). |

No hay **Docker** ni **GitHub Actions** (no existen `Dockerfile` ni `.github/`). No hay ORM (**Sequelize** se quitó en la limpieza; tampoco hay **Prisma**), ni **Jest**, **zod**, **nodemailer**, **node-cron**, **multer** o **Postman**.

#### Angular

> **En una frase:** el *framework* con el que está hecha toda la parte visual de CarWeb.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un *framework* de Google para construir aplicaciones web de una sola página (SPA) con componentes, rutas e inyección de dependencias. |
| **¿Qué hace en CarWeb?** | Dibuja las 18 rutas más el comodín (catálogo, detalle, compra, citas, portal del empleado y del gerente), valida formularios y llama a la API con `HttpClient`. |
| **¿Cómo funciona?** | 1. `main.ts` arranca `AppComponent` con `appConfig`. <br>2. `provideRouter(routes)` carga cada página bajo demanda (`loadComponent`). <br>3. Las páginas guardan su estado en *signals* y piden datos con `rxResource`. <br>4. Al cambiar un signal, Angular vuelve a dibujar solo lo necesario. |
| **¿Dónde y cómo se utiliza?** | Configuración en `CarWebCode/frontend/src/app/app.config.ts:12-21`, rutas en `app.routes.ts:4-148`, páginas en `src/app/pages/`, componentes en `src/app/components/`. |
| **¿Qué pasa si se borra?** | Quitar `@angular/*` de `package.json`: `npm install` deja fuera el *framework* y `ng build` falla en cada `import`. Sin Angular no existe ninguna pantalla; la API seguiría funcionando sola. |
| **¿Cómo se haría en otra tecnología?** | Con HTML y JavaScript puro usando `fetch`; habría que escribir a mano el enrutado y el redibujado. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/app.config.ts (líneas 12–21)
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideClientHydration(),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
    // Prices are in Mexican pesos; number formatting uses Angular's default en-US locale.
    { provide: DEFAULT_CURRENCY_CODE, useValue: 'MXN' },
  ]
};
```

**Alternativa básica (HTML + JavaScript con `fetch`):**

```html
<ul id="cars"></ul>
<script>
  fetch('/api/v1/cars?page=1')
    .then((r) => r.json())
    .then((res) => {
      document.getElementById('cars').innerHTML = res.data
        .map((c) => `<li>${c.brand} ${c.model} — $${c.price}</li>`)
        .join('');
    });
</script>
```

#### TypeScript

> **En una frase:** JavaScript con tipos, para detectar errores antes de ejecutar.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un lenguaje que agrega tipos estáticos a JavaScript y se compila (transpila) a JavaScript normal. |
| **¿Qué hace en CarWeb?** | Todo el backend y el frontend están en TypeScript. Las interfaces de `models/` fijan la forma de los datos y de cada respuesta de la API. |
| **¿Cómo funciona?** | El compilador revisa los tipos con reglas estrictas (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` en `backend/tsconfig.json`). En desarrollo, `tsx` ejecuta el `.ts` directamente; `npm run build` genera JavaScript en `dist/`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/tsconfig.json`, `CarWebCode/frontend/tsconfig.json`; tipos de la API en `backend/src/models/` y `frontend/src/app/models/`. |
| **¿Qué pasa si se borra?** | Sin `typescript` no compila `npm run build` ni `ng build`. Si se quitan los tipos y se deja JS, la app puede correr, pero se pierde la detección de errores como campos mal escritos. |
| **¿Cómo se haría en otra tecnología?** | JavaScript puro, documentando los tipos con comentarios JSDoc. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/models/car.model.ts (líneas 21–29)
export interface CarSummary {
  id: number;
  brand: string;
  model: string;
  year: number;
  mileage: number;
  price: number;
  photoUrl: string | null;
}
```

**Alternativa básica (JavaScript con JSDoc):**

```js
/**
 * @typedef {Object} CarSummary
 * @property {number} id
 * @property {string} brand
 * @property {string} model
 * @property {number} price
 */

/** @param {CarSummary} car */
function label(car) {
  return `${car.brand} ${car.model}: ${car.price}`;
}
```

#### Tailwind CSS

> **En una frase:** estilos escritos como clases cortas directamente en el HTML.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un *framework* de CSS "utility-first": cada clase aplica una sola regla (`p-4`, `rounded-lg`, `text-white`). |
| **¿Qué hace en CarWeb?** | Da el aspecto de todas las páginas. Define la paleta de CarWeb (`--color-inferno`, `--color-graphite`…) y clases compartidas como `.btn`, `.ws-panel` y `.ws-pill`. |
| **¿Cómo funciona?** | 1. `styles.css` importa Tailwind v4. <br>2. `@theme` declara los colores y genera clases como `bg-inferno`. <br>3. PostCSS, con el *plugin* `@tailwindcss/postcss` (`.postcssrc.json`), genera solo las clases que aparecen en las plantillas. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/frontend/src/styles.css:3-249`, `CarWebCode/frontend/.postcssrc.json`; clases en todos los `.html` de `src/app/`. |
| **¿Qué pasa si se borra?** | Quitar `tailwindcss` o `@tailwindcss/postcss`: `ng build` falla en `@import 'tailwindcss'`. Borrar solo las clases: la app funciona igual, pero se ve sin diseño (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | Con CSS normal en un archivo de estilos y clases con nombre propio. |

**En el código de CarWeb:**

```css
/* CarWebCode/frontend/src/styles.css (líneas 3, 8–13 y 170–172) */
@import 'tailwindcss';
@theme static {
  --font-sans: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  --color-graphite: #26292c;
  --color-inferno: #af0e08;
  --color-inferno-dark: #8c0b06;
  /* ... */
}
.btn {
  @apply inline-flex cursor-pointer items-center gap-[0.4rem] rounded-lg border border-primary bg-primary px-4 py-[0.55rem] font-semibold text-white no-underline hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60;
}
```

**Alternativa básica (CSS normal):**

```css
:root { --inferno: #af0e08; --inferno-dark: #8c0b06; }
.btn {
  display: inline-flex;
  padding: 0.55rem 1rem;
  border-radius: 0.5rem;
  background: var(--inferno);
  color: #fff;
  font-weight: 600;
}
.btn:hover { background: var(--inferno-dark); }
.btn:disabled { opacity: 0.6; cursor: not-allowed; }
```

#### Angular SSR (renderizado en el servidor)

> **En una frase:** la parte de Angular que puede generar el HTML en el servidor antes de mandarlo al navegador.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | *Server-Side Rendering*: el servidor ejecuta Angular y envía HTML ya armado; luego el navegador lo "hidrata" y lo vuelve interactivo. |
| **¿Qué hace en CarWeb?** | Solo la página de inicio y las rutas desconocidas se prerenderizan. Todas las demás rutas usan `RenderMode.Client` porque necesitan datos en vivo, el token del enlace o la sesión de `sessionStorage`. |
| **¿Cómo funciona?** | `app.routes.server.ts` decide el modo por ruta. `src/server.ts` es un Express que sirve los archivos compilados y pasa el resto a `AngularNodeAppEngine`. Los servicios usan `isPlatformBrowser` para no tocar `sessionStorage` en el servidor. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/frontend/src/app/app.routes.server.ts:3-93`, `src/server.ts:12-68`, `src/main.server.ts`, `angular.json` (`"outputMode": "server"`). |
| **¿Qué pasa si se borra?** | Quitar `@angular/ssr`: falla la compilación de `server.ts` y `app.config.server.ts`. Si además se quita la configuración de `angular.json`, la app sigue igual como SPA, pero la portada ya no llega prerenderizada. |
| **¿Cómo se haría en otra tecnología?** | Sin SSR: una SPA pura servida como archivos estáticos (`ng new --ssr=false`). |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/app.routes.server.ts (líneas 3–13 y 89–92)
export const serverRoutes: ServerRoute[] = [
  // The catalog shows live data from the API, so it renders in the browser
  // instead of being prerendered at build time.
  {
    path: 'cars',
    renderMode: RenderMode.Client
  },
  // ...
  {
    path: '**',
    renderMode: RenderMode.Prerender
  // ...
```

**Alternativa básica (Express sirviendo una SPA sin SSR):**

```js
import express from 'express';
import { join } from 'node:path';

const app = express();
const dist = join(import.meta.dirname, 'dist/browser');
app.use(express.static(dist));
app.use((_req, res) => res.sendFile(join(dist, 'index.html')));
app.listen(4000);
```

#### Node.js

> **En una frase:** el programa que ejecuta JavaScript (y TypeScript compilado) fuera del navegador.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un entorno de ejecución de JavaScript basado en el motor V8, con acceso a red, archivos y procesos. |
| **¿Qué hace en CarWeb?** | Ejecuta el servidor de la API, la tarea programada de reservas y el servidor SSR de Angular. También provee `node:crypto` (tokens y hash) y `node:fs/promises` (guardar fotos y contratos). |
| **¿Cómo funciona?** | Un solo hilo con un ciclo de eventos: mientras espera a MySQL, atiende otras peticiones. Por eso todo el código usa `async/await`. |
| **¿Dónde y cómo se utiliza?** | Punto de entrada `CarWebCode/backend/src/app.ts:11-24`; scripts en `backend/package.json` (`dev`, `start`, `build`). |
| **¿Qué pasa si se borra?** | Sin Node.js no se puede instalar dependencias ni arrancar backend ni frontend. |
| **¿Cómo se haría en otra tecnología?** | Con Python ejecutando un servidor Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/app.ts (líneas 11–22)
async function main() {
  try {
    // Fails fast when the database is unreachable.
    await pool.query("SELECT 1");
    new Server({ port, routes }).start();
    // Releases trade reservations older than 72 hours, every 5 minutes (never while testing).
    if (process.env["NODE_ENV"] !== "test") startReservationExpiryJob();
  } catch (e) {
    console.log(e);
    process.exit(1);
  }
}
```

**Alternativa básica (Python):**

```python
from app import create_app, start_reservation_job

def main():
    try:
        app = create_app()
        start_reservation_job()
        app.run(port=3000)
    except Exception as error:
        print(error)
        raise SystemExit(1)

main()
```

#### Express

> **En una frase:** la librería que recibe las peticiones HTTP y decide qué función las atiende.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un *framework* minimalista de Node.js para servidores web: rutas, *middleware* y respuestas JSON. |
| **¿Qué hace en CarWeb?** | Expone los 49 *endpoints* bajo `/api/v1`, agrega cabeceras de seguridad (`helmet`), aplica CORS, convierte el JSON del cuerpo y maneja errores. En el frontend sirve la app compilada (SSR). |
| **¿Cómo funciona?** | 1. Cada `use()` agrega un *middleware* en orden: primero `helmet` y CORS, para que también los errores lleven sus cabeceras. <br>2. `/api/v1/sale-offers` acepta cuerpos de hasta 70 MB (de 3 a 10 fotos en base64); el resto, el límite por defecto (100 KB). <br>3. Si ninguna ruta coincide, responde `notFoundHandler`. <br>4. En Express 5, si un controlador `async` lanza un error, este llega solo a `errorHandler`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/server.ts:6-27`, rutas en `src/routes/*.ts`, servidor SSR en `frontend/src/server.ts`. |
| **¿Qué pasa si se borra?** | Quitar `express`: falla el `import` en `server.ts` y en todas las rutas; el backend no arranca. Sin `express.json()`, `req.body` llega vacío y todas las validaciones responden 400. |
| **¿Cómo se haría en otra tecnología?** | Con Flask (Python); cambiar Express obliga a reescribir rutas, *middleware* y pruebas con Supertest. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/server.ts (líneas 9–22)
  constructor(private readonly options: { port: number; routes: Router }) {
    this.server.use(helmet());
    this.server.use(cors({ origin: process.env["FRONTEND_ORIGIN"] || "http://localhost:4200" }));
    // ...
    this.server.use("/api/v1/sale-offers", express.json({ limit: "70mb" }));
    this.server.use(express.json());
    this.server.use("/api/v1", options.routes);
    this.server.use(notFoundHandler);
    this.server.use(errorHandler);
  }
```

**Alternativa básica (Flask):**

```python
from flask import Flask, jsonify
from flask_cors import CORS

app = Flask(__name__)
CORS(app)
@app.get("/api/v1/cars/<int:car_id>")
def get_car(car_id):
    return jsonify({"id": car_id})
@app.errorhandler(404)
def not_found(_):
    return jsonify({"error": "Route not found"}), 404
```

#### MySQL 8 y su acceso con mysql2

> **En una frase:** la base de datos relacional donde vive toda la información, consultada con SQL escrito a mano.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un sistema gestor de bases de datos relacional (SGBD) que guarda datos en tablas y garantiza reglas con llaves y restricciones. |
| **¿Qué hace en CarWeb?** | Guarda personal, autos, refacciones, citas, pruebas, operaciones, documentos, contadores y bitácoras en 16 tablas. Muchas reglas de negocio viven aquí (CHECK, UNIQUE, triggers). |
| **¿Cómo funciona?** | 1. `schema.sql` crea la base con motor InnoDB (soporta transacciones y llaves foráneas). <br>2. El backend abre un *pool* de hasta 10 conexiones con `mysql2/promise`. <br>3. Cada consulta usa `?` como marcador y los valores van aparte (consulta parametrizada). <br>4. No hay ORM: el SQL se escribe a mano en los servicios. |
| **¿Dónde y cómo se utiliza?** | Esquema en `CarWebCode/sql/schema.sql`, datos de prueba en `seed.sql`, *pool* en `backend/src/conf/dbConnection.ts:7-20`, consultas en `backend/src/services/`. |
| **¿Qué pasa si se borra?** | Sin MySQL encendido, el `SELECT 1` de `app.ts` falla y el proceso termina con código 1. Si falta una tabla, el *endpoint* que la usa responde 500. |
| **¿Cómo se haría en otra tecnología?** | Con SQLite; habría que quitar lo que SQLite no tiene igual (ENUM, `FOR UPDATE`, `utf8mb4_0900_ai_ci`). |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/conf/dbConnection.ts (líneas 7–19)
export const pool = mysql.createPool({
  user: DB_USER!,
  password: DB_PASSWORD!,
  database: DB_NAME!,
  host: DB_HOST!,
  port: Number(DB_PORT),
  waitForConnections: true,
  connectionLimit: 10,
  maxIdle: 10,
  idleTimeout: 60000,
  queueLimit: 0,
  enableKeepAlive: true,
```

**Alternativa básica (Python + SQLite):**

```python
import sqlite3

db = sqlite3.connect("carweb.db")
db.execute("""CREATE TABLE IF NOT EXISTS staff (
  staff_id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('Employee', 'Manager')))""")

def find_staff(email):
    return db.execute("SELECT * FROM staff WHERE email = ?", (email,)).fetchone()
```

#### JWT (JSON Web Token)

> **En una frase:** una "credencial firmada" que el servidor entrega al iniciar sesión y que el navegador presenta en cada petición.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un token de texto con tres partes (encabezado, datos y firma). La firma demuestra que nadie modificó los datos. |
| **¿Qué hace en CarWeb?** | Identifica al personal. Lleva el `sub` (id del empleado) y el `role`; dura 8 horas. **Se envía en la cabecera `Authorization: Bearer`, no en una cookie `httpOnly`.** |
| **¿Cómo funciona?** | 1. `login` (`services/user.service.ts`) firma el token con `JWT_SECRET`. <br>2. `AuthService` lo guarda en `sessionStorage`. <br>3. El interceptor `authInterceptor` lo agrega en la cabecera de cada petición. <br>4. `authenticateToken` lo verifica y llena `req.auth`. |
| **¿Dónde y cómo se utiliza?** | Firma: `backend/src/services/user.service.ts:62-66`. Verificación: `middlewares/auth.middleware.ts:13-28`. Envío: `frontend/src/app/services/auth.service.ts:59-62` (`authInterceptor`). |
| **¿Qué pasa si se borra?** | Sin `jsonwebtoken` falla el `import` y el backend no arranca. Sin el middleware, todas las rutas del personal quedarían abiertas a cualquiera (fallo silencioso grave). |
| **¿Cómo se haría en otra tecnología?** | Con sesión en el servidor (`express-session`) y una cookie `httpOnly`; habría que cambiar el *middleware* y quitar el interceptor de Angular. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/user.service.ts (líneas 63–66)
  const secret = process.env["JWT_SECRET"];
  if (!secret) throw new Error("JWT_SECRET is not configured");
  const role = String(user["role"]);
  const token = jwt.sign({ role }, secret, { subject: String(user["staff_id"]), expiresIn: "8h" });
```

**Alternativa básica (`express-session`, cookie httpOnly):**

```js
import session from 'express-session';

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'strict', maxAge: 8 * 60 * 60 * 1000 },
}));
// al iniciar sesión:  req.session.user = { id: staff.staff_id, role };
// en cada ruta:       if (!req.session.user) return res.status(401).end();
```

#### Vitest

> **En una frase:** la herramienta que ejecuta las pruebas automáticas del backend.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un *framework* de pruebas para JavaScript/TypeScript compatible con la API de Jest (`describe`, `it`, `expect`, `vi.mock`). |
| **¿Qué hace en CarWeb?** | Corre 21 pruebas del backend en 5 archivos: login, catálogo, citas, motor de precios y máquina de estados de las operaciones. La base de datos se reemplaza por un *mock* (`tests/mockDb.ts`), así que no hace falta MySQL. |
| **¿Cómo funciona?** | Busca los archivos `*.test.ts`, los ejecuta y compara resultados con `expect`. Cada archivo cambia `src/conf/dbConnection.ts` por `tests/mockDb.ts` con `vi.mock`, y cada prueba dice qué filas "devuelve" la base. |
| **¿Dónde y cómo se utiliza?** | `npm test` en `CarWebCode/backend` (`vitest run`). Pruebas en `backend/tests/`. |
| **¿Qué pasa si se borra?** | Quitar `vitest`: `npm test` falla con "command not found" y ninguna prueba corre. La app sigue funcionando, pero se pierde la red de seguridad. |
| **¿Cómo se haría en otra tecnología?** | Con `pytest` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/tests/cars.test.ts (líneas 5–16)
vi.mock("../src/conf/dbConnection.ts", () => import("./mockDb.ts"));

const row = { car_id: 7, brand: "Mazda", model: "3", year: 2022, mileage: 20000, sale_price: "350000.00", photo_url: null };

describe("public catalog (US-03, US-05)", () => {
  beforeEach(() => db.query.mockReset());

  it("lists available cars with pagination", async () => {
    db.query.mockResolvedValueOnce([[row]]).mockResolvedValueOnce([[{ total: 1 }]]);
    const res = await request(app()).get("/api/v1/cars?page=1&brand=Mazda");
    expect(res.status).toBe(200);
```

**Alternativa básica (pytest):**

```python
from unittest.mock import patch
from app import create_app

def test_lists_available_cars():
    with patch("app.db.query", return_value=[{"car_id": 7, "brand": "Mazda"}]):
        res = create_app().test_client().get("/api/v1/cars?page=1")
    assert res.status_code == 200
```

---

## 4. Arquitectura

CarWeb es una aplicación **cliente-servidor**: Angular (cliente) habla con una API REST en Express (servidor) que guarda todo en MySQL. El backend es un **monolito modular en capas**: un solo proceso, dividido por módulos del negocio y, dentro de cada módulo, por capas.

### Qué arquitectura usa y dónde se ve en el código

| Estilo | Qué significa | Dónde se ve en CarWeb |
| --- | --- | --- |
| Cliente-servidor | El navegador pide, el servidor responde JSON. | Angular llama a `/api/v1/...` (`frontend/src/environments/environment.ts:3`); Express responde en `backend/src/server.ts:19`. |
| Monolito modular | Un solo backend, pero separado por módulos del negocio. | `backend/src/routes/index.ts:14-20` monta los módulos: `/cars`, `/users`, `/appointments`, `/test-drives`, `/spare-parts`, `/manager/data`, y sin prefijo propio las cotizaciones, compras, ofertas de venta y operaciones (`trade.routes.ts`). |
| Capas | Cada capa solo llama a la de abajo: ruta → validador → controlador → servicio → base. | Módulo de catálogo: `car.routes.ts` → `car.validators.ts` → `car.controller.ts` → `car.service.ts` → `pool`. |
| MVC | Modelo (datos), Vista (pantalla), Controlador (recibe la petición). | Modelo: `models/` (tipos), `services/` (consultas) y las tablas. Vista: componentes de Angular. Controlador: `backend/src/controllers/`. |
| Módulos de funciones | Cada archivo exporta funciones; quien las usa las importa. El backend no usa clases ni inyección de dependencias. | `import * as cars from "../services/car.service.js"` en `controllers/car.controller.ts:3`. Frontend: `inject(HttpClient)` en cada servicio de Angular. |

**Un solo estilo en todo el backend.** Desde la limpieza del 2026-12-13, todos los módulos siguen el mismo camino: la ruta aplica el rol y las reglas de `express-validator`, el controlador toma los datos con `matchedData` y llama al servicio, y el servicio contiene las reglas de negocio y el SQL. Las operaciones de varias sentencias usan `withTransaction` (`utils/transaction.ts:8-22`). Si preguntan por qué no hay repositorios: en un proyecto de este tamaño, la capa de repositorio solo repetía la del servicio, y las pruebas reemplazan el *pool* completo con `vi.mock`.

```mermaid
flowchart TB
    subgraph Navegador["Frontend Angular (localhost:4200)"]
        P["Páginas<br/>pages/"] --> C["Componentes<br/>components/"]
        P --> S["Servicios Angular<br/>services/"]
        G["Guards<br/>guards/role.guard.ts"] --> A["AuthService"]
        S --> H["HttpClient"]
        A --> I["authInterceptor<br/>(agrega el token)"]
        I --> H
    end
    H -- "HTTP JSON /api/v1 (proxy)" --> R
    subgraph Servidor["Backend Express (localhost:3000)"]
        R["Rutas<br/>routes/"] --> M["Middleware<br/>auth, límite, errores"]
        M --> V["Validadores<br/>validators/ (express-validator)"]
        V --> CT["Controladores<br/>controllers/"]
        CT --> SV["Servicios con SQL<br/>services/"]
        SV --> MD["Tipos y constantes<br/>models/"]
        SV --> POOL["Pool mysql2<br/>conf/dbConnection.ts"]
        J["Tarea programada<br/>jobs/"] --> SV
    end
    SV --> PDF[("Contratos PDF<br/>storage/contracts")]
    POOL --> DB[("MySQL 8<br/>base carweb")]
```

### Árbol de carpetas (3 niveles)

```text
CarWeb_repository/
├── README.md                      Cómo instalar y arrancar todo
├── Documentation/                 Documentación del equipo
│   ├── Info.md                    Bitácora de cambios (qué, uso y porqué)
│   ├── ejemplo-contrato-CT-2026-0003.pdf  Contrato de ejemplo con datos de prueba
│   ├── Tecnical_Data/             Arquitectura, seguridad y tecnologías planeadas
│   ├── UserStories/               Historias de usuario del personal (Employee, Manager)
│   └── Entity-relationship_model/ Diagrama entidad-relación (PNG)
├── docs/
│   └── GUIA_DE_ESTUDIO.md         Esta guía
└── CarWebCode/
    ├── sql/                       schema.sql, seed.sql, queries.sql, checks.sql y migrations/
    ├── backend/                   API REST en Express + TypeScript
    │   ├── src/                   Código del servidor (ver tabla siguiente)
    │   └── tests/                 5 archivos de pruebas Vitest, mockDb.ts y helpers.ts
    └── frontend/                  Aplicación Angular
        ├── src/                   main.ts, server.ts (SSR), styles.css, app/
        └── public/                favicon.svg
```

| Carpeta del backend (`CarWebCode/backend/src/`) | Para qué sirve |
| --- | --- |
| `conf/` | El *pool* de conexiones de mysql2 (`dbConnection.ts`). |
| `config/` | Reglas de precios que el equipo ajusta con el cliente (`pricing.ts`) y datos de la agencia para los contratos (`agency.ts`). |
| `models/` | Tipos e interfaces de los datos y sus valores permitidos (estados, tipos de cita, formas de pago, documentos requeridos). Uno por módulo: `car`, `appointment`, `testDrive`, `sparePart` y `trade`. |
| `routes/` | Asocia método + ruta con su rol, sus reglas de validación y su controlador. |
| `middlewares/` | Autenticación y rol (`staffOnly`, `managerOnly`), límite de peticiones, respuesta de errores de validación (`validate`) y manejo de errores. |
| `validators/` | Reglas de `express-validator` por módulo; las compartidas (ids, textos, fechas, teléfono, correo) están en `common.ts`. |
| `controllers/` | Toman los datos validados con `matchedData`, llaman al servicio y escriben `res`. Uno por módulo (7). |
| `services/` | Reglas de negocio y SQL de cada módulo, el motor de precios (`pricing.engine.ts`), la máquina de estados (`tradeStateMachine.ts`) y los contratos en PDF (14 archivos). |
| `errors/` | La clase `HttpError`, con el código HTTP que se debe responder. |
| `jobs/` | Tareas programadas (liberar reservas vencidas). |
| `utils/` | Utilidades: fotos, token del enlace, horarios, transacciones, bitácora y correo (`logger.ts`). |

| Carpeta del frontend (`CarWebCode/frontend/src/app/`) | Para qué sirve |
| --- | --- |
| `pages/` | Una carpeta por pantalla (22 páginas). |
| `components/` | 11 piezas reutilizables: encabezados, buscador, tarjeta de auto, modal de cita, desglose de precio, lista de requisitos y diálogo de motivo, entre otras. |
| `services/` | 8 servicios: llamadas a la API y sesión (`AuthService`, que también exporta el interceptor). |
| `guards/` | `role.guard.ts`: bloquea rutas del personal si no hay sesión con el rol correcto. |
| `models/` | Interfaces de los datos que devuelve la API y constantes como `PHONE_PATTERN`. |
| `directives/` | `ImgFallbackDirective`: cambia una foto rota por un dibujo genérico. |
| `utils/` | Fechas y horario de atención (`datetime.ts`) y mensajes de error (`http-error.ts`). |

### Reglas de dependencia

| Capa | Puede llamar a | No debe llamar a |
| --- | --- | --- |
| Ruta | Middleware, validador y controlador | Servicio, base |
| Validador | `express-validator`, `models/` y `utils/` | Base, servicio |
| Controlador | Servicio (y `matchedData`) | SQL directo |
| Servicio | `pool` o la conexión de la transacción, otros servicios, `models/`, `utils/` y `HttpError` | `req`, `res` |
| Componente Angular | Servicios Angular y `utils/` | `HttpClient` directo, `fetch` |

Ejemplo que respeta las reglas: el controlador del catálogo no sabe que existe MySQL. Solo toma los datos ya validados y llama al servicio:

```ts
// CarWebCode/backend/src/controllers/car.controller.ts (líneas 5–9)
// Public catalog (US-03, US-04, US-05): GET /cars?page=1&search=&brand=&model=  and  GET /cars/:id
export const listCatalog = async (req: Request, res: Response) => {
  const { page = 1, ...filters } = matchedData(req);
  res.json(await cars.listCatalog(page, filters));
};
```

### Rutas de Angular

| Ruta | Página | Guard | Flujo |
| --- | --- | --- | --- |
| `/` | `HomeComponent` | — | 1 |
| `/cars` | `CarCatalogComponent` | — | 1 |
| `/cars/:id` | `CarDetailComponent` | — | 1 y 3 |
| `/cars/:id/buy` | `BuyCarComponent` | — | 4 |
| `/sell-my-car` | `SellMyCarComponent` | — | 4 |
| `/appointments/:id/manage` | `ManageAppointmentComponent` | — (token en `?token=`) | 3 y 4 |
| `/login` | `LoginComponent` | — | 1 |
| `/employee` | `EmployeeHomeComponent` | `employeeGuard` | 1 |
| `/employee/profile` | `EmployeeProfileComponent` | `employeeGuard` | 1 |
| `/employee/appointments` | `EmployeeAppointmentsComponent` | `employeeGuard` | 3 |
| `/employee/test-drives` | `EmployeeTestDrivesComponent` | `employeeGuard` | 5 |
| `/employee/trades` | `EmployeeTradesComponent` | `employeeGuard` | 6 |
| `/employee/trades/:id/register` | `TradeRegisterComponent` | `employeeGuard` | 5 y 6 |
| `/manager/approvals` | `ManagerApprovalsComponent` | `managerGuard` | 6 |
| `/manager/approvals/:id` | `ManagerApprovalDetailComponent` | `managerGuard` | 6 |
| `/manager` | `ManagerHomeComponent` | `managerGuard` | 1 |
| `/manager/staff` | `StaffManagementComponent` | `managerGuard` | 1 |
| `/manager/inventory` | `ManagerInventoryComponent` | `managerGuard` | 2 |
| `/manager/data/:table` | `ManagerTableComponent` | `managerGuard` | 2 y 7 |
| `/spare-parts` | `SparePartCatalogComponent` | — | 7 |
| `/spare-parts/register` | `SparePartsComponent` | `managerGuard` | 7 |
| `/spare-parts/:id` | `SparePartDetailComponent` | — | 2 y 7 |
| `**` | redirige a `/` | — | — |

### Fichas de cada capa

#### Capa de rutas (Express Router)

> **En una frase:** la tabla que dice "esta URL con este método la atiende esta función".

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un `Router` de Express agrupa rutas con un prefijo común y les asigna *middleware* y un controlador. |
| **¿Qué hace en CarWeb?** | Define los 49 *endpoints*: para cada uno, qué rol necesita (`staffOnly`, `managerOnly` o ninguno), qué reglas de validación pasa y qué controlador lo atiende. `routes/index.ts` monta los 6 archivos de rutas y la ruta de las tablas del gerente. |
| **¿Cómo funciona?** | Express prueba las rutas en el orden en que se montaron. `trade.routes.ts` se monta primero para que el `GET /cars/:id` del catálogo no atienda `GET /cars/:id/quote` (`routes/index.ts:13-14`). Dentro de `car.routes.ts`, las rutas fijas del inventario (`/getAllCars`…) van antes de `/:id`, para que `getAllCars` no se tome como un id. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/routes/` (7 archivos); se monta en `server.ts:19` bajo `/api/v1`. |
| **¿Qué pasa si se borra?** | Borrar un archivo de rutas: falla el `import` en `index.ts` y no arranca el backend. Borrar una línea: ese *endpoint* responde 404 `Route not found`. Si `/:id` se pusiera antes de `/getAllCars`, `GET /cars/getAllCars` caería en el catálogo y respondería 400 (id inválido). |
| **¿Cómo se haría en otra tecnología?** | Con *blueprints* de Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/routes/car.routes.ts (líneas 8–17)
// Inventory (RegisterAndUpdateInventory): managers only. Before /:id so its fixed paths match first.
router.get("/getAllCars", ...managerOnly, rules.inventoryListRules, cars.listInventory);
router.post("/createCar", ...managerOnly, rules.createCarRules, cars.createCar);
router.put("/updateCar/:id", ...managerOnly, rules.updateCarRules, cars.updateCar);
router.patch("/updatePrice/:id", ...managerOnly, rules.updatePriceRules, cars.updatePrice);
router.delete("/deleteCar/:id", ...managerOnly, rules.carIdRules, cars.deleteCar);

// Public catalog: it can be browsed without logging in (US-03).
router.get("/", rules.catalogRules, cars.listCatalog);
router.get("/:id", rules.carIdRules, cars.getCatalogCar);
```

**Alternativa básica (Flask Blueprint):**

```python
from flask import Blueprint
from auth import manager_only

cars = Blueprint("cars", __name__, url_prefix="/api/v1/cars")

@cars.get("/getAllCars")
@manager_only
def get_all_cars():
    return {"cars": []}

# app.register_blueprint(cars)
```

#### Capa de middleware

> **En una frase:** funciones que se ejecutan **antes** del controlador (o al final, si hubo error).

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | En Express, una función `(req, res, next)` que puede responder, modificar `req` o llamar a `next()` para seguir. |
| **¿Qué hace en CarWeb?** | `authenticateToken` verifica el JWT; `staffOnly` y `managerOnly` lo combinan con la revisión del rol; `loginLimiter` y `publicWriteLimiter` limitan las peticiones; `validate` responde 400 si una regla falló; `notFoundHandler` responde 404 y `errorHandler` convierte errores en JSON `{ message }`. |
| **¿Cómo funciona?** | Se encadenan en la ruta: `...managerOnly, reglas, controlador`. `staffOnly` y `managerOnly` son arreglos de dos funciones (token y rol), por eso se escriben con `...`. Si uno responde (401, 403 o 400), los siguientes no se ejecutan. El manejador de errores se reconoce porque tiene 4 parámetros. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/middlewares/` (`auth.middleware.ts`, `rateLimit.ts`, `validate.ts`, `errorHandler.ts`); se usan en todos los archivos de `routes/` y en `server.ts:20-21`. |
| **¿Qué pasa si se borra?** | Ver fichas de la [sección 8](#81-middleware-y-errores). Resumen: sin ellos, las rutas del personal quedan abiertas y los errores salen como HTML de Express. |
| **¿Cómo se haría en otra tecnología?** | Con decoradores o `before_request` en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/routes/user.routes.ts (líneas 9–15)
router.post("/login", loginLimiter, rules.loginRules, users.login);
router.get("/", ...managerOnly, rules.listStaffRules, users.listStaff);
router.post("/", ...managerOnly, rules.registerStaffRules, users.registerStaff);
router.put("/:id", ...managerOnly, rules.updateStaffRules, users.updateStaff);
router.delete("/:id", ...managerOnly, rules.staffIdRules, users.deleteStaff);
router.get("/me/profile", ...staffOnly, users.getOwnProfile);
router.put("/me/profile", ...staffOnly, rules.updateOwnProfileRules, users.updateOwnProfile);
```

**Alternativa básica (Flask `before_request`):**

```python
from flask import Blueprint, request, abort, g
from tokens import verify_token

staff = Blueprint("staff", __name__)

@staff.before_request
def authenticate():
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        abort(401)
    g.auth = verify_token(header[7:])
```

#### Capa de controladores

> **En una frase:** la función que recibe la petición, coordina el trabajo y escribe la respuesta.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | En MVC, el controlador traduce una petición HTTP a una llamada de negocio y el resultado a una respuesta HTTP. |
| **¿Qué hace en CarWeb?** | 7 archivos en `controllers/`, uno por módulo: `car`, `appointment`, `testDrive`, `sparePart`, `user`, `trade` (cotización, compra, venta y cierre de la operación) y `managerData`. Todos son "delgados": no validan ni ejecutan SQL. |
| **¿Cómo funciona?** | Cada controlador es una función flecha `async (req, res) => {...}`. Lee los datos ya validados con `matchedData(req)` (solo los campos que tienen regla; los demás se ignoran) y el usuario con `req.auth`. No usan `try/catch`: si el servicio lanza un `HttpError`, Express 5 lo pasa a `errorHandler`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/controllers/`; los importa su archivo de rutas con `import * as`. |
| **¿Qué pasa si se borra?** | Falla el `import` en su archivo de rutas y el backend no arranca. |
| **¿Cómo se haría en otra tecnología?** | Con una función de vista en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/controllers/car.controller.ts (líneas 22–31)
export const updateCar = async (req: Request, res: Response) => {
  const { id, ...car } = matchedData(req);
  await cars.updateCar(id, car);
  res.json({ message: "car has been updated" });
};
export const updatePrice = async (req: Request, res: Response) => {
  const { id, salePrice, confirmLowerSalePrice } = matchedData(req);
  await cars.updateSalePrice(id, salePrice, confirmLowerSalePrice === true);
  res.json({ message: "sale price has been updated", salePrice });
};
```

**Alternativa básica (Flask):**

```python
from flask import request, jsonify
from services import car_service

@app.patch("/api/v1/cars/updatePrice/<int:car_id>")
def update_price(car_id):
    data = request.get_json()
    car_service.update_sale_price(car_id, data["salePrice"], data.get("confirmLowerSalePrice") is True)
    return jsonify({"message": "sale price has been updated"})
```

#### Capa de validadores (`express-validator`) y modelos

> **En una frase:** reglas que revisan los datos de entrada antes del controlador, e interfaces que describen la forma de los datos.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un validador revisa tipos y formatos, y limpia los valores (`trim`, números, fechas). Un modelo es una interfaz de TypeScript con la forma de los datos y sus valores permitidos. |
| **¿Qué hace en CarWeb?** | 7 archivos en `validators/`: uno por módulo más `common.ts`, que tiene las reglas compartidas (`id`, `idParam`, `page`, `requiredText`, `optionalText`, `oneOf`, `amount`, `email`, `phone`, `token`, `confirmed`, `datetime` y `appointmentDatetime`). Cada ruta usa una lista de reglas que termina en `validate`, y esta responde `400 { message }` con el primer error. Los modelos (`models/*.model.ts`) guardan los tipos y las listas de valores, como `TRADE_STATUSES` o `PAYMENT_METHODS`, que usan tanto los validadores como los servicios. |
| **¿Cómo funciona?** | 1. Cada regla es una cadena de `express-validator` (`body("year").isInt().toInt()`). <br>2. Las reglas guardan sus resultados en `req`. <br>3. `validate` lee `validationResult(req)` y responde 400 si hay errores. <br>4. El controlador lee `matchedData(req)`: los valores ya limpios. Los validadores no ponen límites de longitud; si un texto no cabe en su columna, MySQL lo rechaza y `errorHandler` responde 400 "A value is too long or not valid". |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/validators/` y `src/models/`; las reglas se ponen en cada línea de `routes/`. |
| **¿Qué pasa si se borra?** | Falla el `import` de la ruta. Si se quita una regla, ese campo deja de llegar en `matchedData` y el servicio lo recibe como `undefined`. Si se quita `validate`, las reglas se evalúan pero nadie responde el error, y llegan datos inválidos al servicio. |
| **¿Cómo se haría en otra tecnología?** | Con `pydantic` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/validators/common.ts (líneas 18–28)
/** A positive integer id, in the body, the path or the query string. */
export const id = (field: string, location: typeof body = body) =>
  location(field).isInt({ gt: 0 }).withMessage(`${field} must be a positive integer`).toInt();

export const idParam = (label = "id") => param("id").isInt({ gt: 0 }).withMessage(`${label} must be a positive integer`).toInt();

/** Optional page of a paginated list (default 1). */
export const page = query("page").optional().isInt({ gt: 0 }).withMessage("page must be a positive integer").toInt();

export const requiredText = (field: string, chain: ValidationChain = body(field)) =>
  chain.isString().withMessage(`${field} is required`).bail().trim().notEmpty().withMessage(`${field} is required`);
```

**Alternativa básica (pydantic):**

```python
from pydantic import BaseModel, Field

class CarQuery(BaseModel):
    page: int = Field(default=1, gt=0)
    search: str | None = None
    brand: str | None = None
    model: str | None = None

# CarQuery(**request.args) lanza ValidationError si algo no cumple
```

#### Capa de servicios (backend)

> **En una frase:** donde viven las reglas de negocio y las consultas SQL de cada módulo.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un módulo de funciones que implementa casos de uso ("agendar cita", "listar catálogo") y habla con la base. |
| **¿Qué hace en CarWeb?** | 14 archivos. De los primeros flujos: `car.service.ts` (catálogo, paginación e inventario), `appointment.service.ts` (citas del personal y del cliente), `testDrive.service.ts`, `sparePart.service.ts`, `user.service.ts` (login y personal) y `managerData.service.ts`. Del Flujo 4: `pricing.engine.ts` (motor puro, sin base), `pricing.service.ts` (cotiza, estima y avisa al gerente), `purchaseRequest.service.ts`, `saleOffer.service.ts` y `trade.service.ts` (funciones compartidas de las operaciones). Del Flujo 6: `tradeClosing.service.ts`, `contract.service.ts` y `tradeStateMachine.ts`. |
| **¿Cómo funciona?** | 1. Ejecuta SQL parametrizado con `pool.query` o `pool.execute`. <br>2. Si necesita varias sentencias atómicas, usa `withTransaction(async (conn) => ...)`: abre la transacción, hace `commit` si todo sale bien y `rollback` si algo lanza un error, y siempre libera la conexión. <br>3. Convierte las columnas `snake_case` a `camelCase`. <br>4. Cuando una regla no se cumple, lanza `new HttpError(404, "...")` o el código que toque. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/services/`; los importan los controladores, otros servicios y la tarea programada. |
| **¿Qué pasa si se borra?** | Falla el `import` en su controlador. Si se olvidara liberar la conexión, el *pool* de 10 conexiones se agotaría y el backend se quedaría colgado sin error visible; por eso todas las transacciones pasan por `withTransaction`. |
| **¿Cómo se haría en otra tecnología?** | Con un módulo de Python que usa `sqlite3` o un ORM como SQLAlchemy. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/testDrive.service.ts (líneas 8–13 y 29–40)
export function scheduleTestDrive(input: NewTestDrive): Promise<TestDrive> {
  return withTransaction(async (conn) => {
    // Locking the car row serializes every scheduling for this car: two simultaneous
    // requests cannot both pass the overlap check and then both insert.
    const [cars] = await conn.query<RowDataPacket[]>("SELECT car_id FROM cars WHERE car_id = ? FOR UPDATE", [input.carId]);
    if (cars.length === 0) throw new HttpError(404, "Car not found");
    // ...
    // Two ranges overlap when each one starts before the other ends (touching ranges are allowed).
    const [overlaps] = await conn.query<RowDataPacket[]>(
      `SELECT ... FROM test_drives
        WHERE car_id = ? AND schedule_start < ? AND schedule_end > ?
        ORDER BY schedule_start LIMIT 1`,
      [input.carId, input.scheduleEnd, input.scheduleStart],
    );
    const overlap = overlaps[0];
    if (overlap) {
      throw new HttpError(409, `The car already has a test drive from ${overlap["schedule_start"]} to ${overlap["schedule_end"]}`);
    }
```

**Alternativa básica (Python + sqlite3):**

```python
def schedule_test_drive(db, data):
    with db:  # transacción: commit al salir, rollback si hay excepción
        overlap = db.execute(
            "SELECT 1 FROM test_drives WHERE car_id = ? AND schedule_start < ? AND schedule_end > ?",
            (data["car_id"], data["end"], data["start"]),
        ).fetchone()
        if overlap:
            raise Conflict("The car already has a test drive at that time")
        db.execute("INSERT INTO test_drives (car_id, schedule_start, schedule_end) VALUES (?, ?, ?)",
                   (data["car_id"], data["start"], data["end"]))
```

#### Clase de error HTTP

> **En una frase:** un error que ya sabe con qué código HTTP debe responder.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una subclase de `Error` que guarda un `status` HTTP y, si hace falta, campos extra para la respuesta (`details`). |
| **¿Qué hace en CarWeb?** | Los servicios lanzan `new HttpError(status, mensaje)` con 400, 404, 409, 422, 423 o 503. `errorHandler` la convierte en `{ message, ...details }`. En el Flujo 6, el 409 (faltan requisitos) y el 422 (faltan datos) agregan `missing`: la lista completa de lo que falta. |
| **¿Cómo funciona?** | `HttpError` recibe `status`, mensaje y `details` (vacío por defecto). `errorHandler` pregunta `err instanceof HttpError`. Todas las respuestas de error de la API tienen el campo `message`, y el frontend lo lee con `apiErrorText`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/errors/HttpError.ts:1-11`; se importa en `errorHandler.ts`, los servicios y `tradeStateMachine.ts`. |
| **¿Qué pasa si se borra?** | Falla el `import` en cada servicio. Si se lanzan `Error` normales, todo error de negocio llegaría como 500. |
| **¿Cómo se haría en otra tecnología?** | Con `werkzeug.exceptions` en Flask (`BadRequest`, `NotFound`, `Conflict`). |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/errors/HttpError.ts (líneas 1–11)
/** An error with the HTTP status to answer. errorHandler sends `{ message, ...details }`. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** Extra fields for the response body, for example { missing: [...] }. */
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
```

**Alternativa básica (Flask/werkzeug):**

```python
from werkzeug.exceptions import NotFound, HTTPException
from flask import jsonify

def get_car(car_id):
    car = find_car(car_id)
    if car is None:
        raise NotFound("Car not found")
    return car

@app.errorhandler(HTTPException)
def http_error(error):
    return jsonify({"message": error.description}), error.code
```

#### Componentes de Angular (páginas y componentes de presentación)

> **En una frase:** cada pieza de pantalla, con su HTML, su lógica y su estado.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una clase con `@Component` que une una plantilla HTML con datos y eventos. En Angular 22 son *standalone*: declaran sus `imports`. |
| **¿Qué hace en CarWeb?** | 22 páginas en `pages/` y 11 componentes en `components/`. Las páginas piden datos; los componentes de presentación (`CarCardComponent`, `ButtonComponent`) solo reciben `input()` y emiten `output()`. |
| **¿Cómo funciona?** | El estado vive en *signals* (`signal`, `computed`, `linkedSignal`). Los datos remotos se cargan con `rxResource`, que vuelve a pedir cuando cambian sus `params`. Las rutas pasan `:id` y `?token=` como `input()` gracias a `withComponentInputBinding`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/frontend/src/app/pages/` y `components/`; se cargan con `loadComponent` en `app.routes.ts`. |
| **¿Qué pasa si se borra?** | Borrar una página: `ng build` falla en el `import()` de `app.routes.ts`. Borrar un componente usado en una plantilla: error de compilación "is not a known element". |
| **¿Cómo se haría en otra tecnología?** | Con una función de JavaScript que arma el HTML de esa sección. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/pages/car-catalog/car-catalog.component.ts (líneas 13–31)
export class CarCatalogComponent {
  private readonly carService = inject(CarService);
  readonly page = input<string>();
  readonly search = input<string>();
  protected readonly currentPage = computed(() => {
    const parsed = Number(this.page());
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
  });
  protected readonly searchTerm = computed(() => this.search()?.trim() ?? '');
  protected readonly cars = rxResource({
    params: () => ({ page: this.currentPage(), search: this.searchTerm() }),
    stream: ({ params }) => this.carService.getCars(params.page, params.search),
  });
}
```

**Alternativa básica (JavaScript):**

```js
async function renderCatalog(container) {
  const params = new URLSearchParams(location.search);
  const page = Number(params.get('page')) || 1;
  const search = params.get('search') ?? '';
  const res = await fetch(`/api/v1/cars?page=${page}&search=${encodeURIComponent(search)}`);
  const { data } = await res.json();
  container.innerHTML = data.map((c) => `<article>${c.brand} ${c.model}</article>`).join('');
}
renderCatalog(document.querySelector('#catalog'));
```

#### Servicios de Angular

> **En una frase:** clases compartidas que hablan con la API y guardan la sesión.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una clase con `@Injectable({ providedIn: 'root' })`: Angular crea **una sola instancia** y la entrega a quien la pida con `inject()`. |
| **¿Qué hace en CarWeb?** | 8 servicios: `AuthService` (sesión e interceptor), `UserService` (login y personal), `CarService` (catálogo, cotización e inventario), `AppointmentService` (citas, y ver o cancelar la solicitud del cliente), `TradeService` (horarios, compra, oferta de venta, estimación y operaciones), `TestDriveService`, `SparePartService` y `ManagerDataService`. |
| **¿Cómo funciona?** | Cada método devuelve un `Observable` de `HttpClient`. Ninguno arma la cabecera `Authorization`: la agrega `authInterceptor` en todas las peticiones cuando hay sesión. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/frontend/src/app/services/`; los usan páginas y *guards*. |
| **¿Qué pasa si se borra?** | Error de compilación en cada página que lo inyecta. |
| **¿Cómo se haría en otra tecnología?** | Un módulo de JavaScript con funciones `async` que usan `fetch`. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/services/car.service.ts (líneas 11–13 y 40–44)
export class CarService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/cars`;
  // ...
  listInventory(includeOutOfStock = false): Observable<InventoryCar[]> {
    return this.http.get<InventoryCar[]>(`${this.baseUrl}/getAllCars`, {
      params: includeOutOfStock ? { includeOutOfStock: 'true' } : {},
    });
  }
```

**Alternativa básica (módulo JavaScript):**

```js
// inventory.js
const token = () => JSON.parse(sessionStorage.getItem('carweb.session') ?? 'null')?.token ?? '';

export async function listInventory(includeOutOfStock = false) {
  const query = includeOutOfStock ? '?includeOutOfStock=true' : '';
  const res = await fetch(`/api/v1/cars/getAllCars${query}`, {
    headers: { Authorization: `Bearer ${token()}` },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
```

#### Guards de Angular

> **En una frase:** porteros que deciden si el usuario puede entrar a una ruta.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una función `CanActivateFn` que el router ejecuta antes de abrir una ruta; devuelve `true` o una redirección (`UrlTree`). |
| **¿Qué hace en CarWeb?** | `employeeGuard` deja pasar a empleados **y gerentes**; `managerGuard` solo a gerentes. Si no, mandan a `/login`. Los dos salen de la misma fábrica, `roleGuard`. |
| **¿Cómo funciona?** | `roleGuard` recibe una función que pregunta a `AuthService` (`isEmployee()` o `isManager()`). Esos *computed* se calculan de la sesión, que se restaura de `sessionStorage`. Es solo una protección de **experiencia de usuario**: la seguridad real la pone el backend con `staffOnly` y `managerOnly`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/frontend/src/app/guards/role.guard.ts:6-10`; en `canActivate` de `app.routes.ts`. |
| **¿Qué pasa si se borra?** | Cualquiera podría abrir `/manager/inventory`; vería la pantalla, pero la API respondería 401 y no cargaría datos. |
| **¿Cómo se haría en otra tecnología?** | Con un `if` al inicio de la página que redirige con `location.href`. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/guards/role.guard.ts (líneas 5–10)
/** Only staff with the role can open the page; anyone else goes to the login. */
const roleGuard = (allowed: (auth: AuthService) => boolean): CanActivateFn => () =>
  allowed(inject(AuthService)) ? true : inject(Router).createUrlTree(['/login']);

export const employeeGuard = roleGuard((auth) => auth.isEmployee());
export const managerGuard = roleGuard((auth) => auth.isManager());
```

**Alternativa básica (JavaScript):**

```js
const session = JSON.parse(sessionStorage.getItem('carweb.session') ?? 'null');
if (session?.user.role !== 'manager') {
  location.href = '/login';
}
```

#### Interceptor HTTP

> **En una frase:** una función que agrega el token a todas las peticiones en un solo lugar.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | En Angular, un `HttpInterceptorFn` que se ejecuta en cada petición de `HttpClient` y puede modificarla (por ejemplo, agregar cabeceras). |
| **¿Qué hace en CarWeb?** | `authInterceptor` agrega `Authorization: Bearer <token>` a cada petición cuando hay sesión. Las rutas públicas lo ignoran. |
| **¿Cómo funciona?** | Lee `AuthService.token()`. Si hay token, clona la petición con la cabecera (las peticiones de Angular no se pueden modificar, por eso se clonan); si no, la deja igual. Se registra en `app.config.ts:17` con `withInterceptors([authInterceptor])`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/frontend/src/app/services/auth.service.ts:58-62`; actúa en todas las llamadas de los 8 servicios. |
| **¿Qué pasa si se borra?** | Las páginas públicas siguen funcionando, pero todas las del personal reciben 401 "Authentication required", porque ninguna petición lleva el token. |
| **¿Cómo se haría en otra tecnología?** | Con una función `apiFetch` que envuelve `fetch` y agrega la cabecera. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/services/auth.service.ts (líneas 58–62)
/** Sends the session token with every API call (the backend ignores it on public routes). */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = inject(AuthService).token();
  return next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req);
};
```

**Alternativa básica (envoltura de `fetch`):**

```js
export function apiFetch(url, options = {}) {
  const token = JSON.parse(sessionStorage.getItem('carweb.session') ?? 'null')?.token;
  const headers = { ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(url, { ...options, headers });
}
// apiFetch('/api/v1/users')
```

---

## 5. Base de datos

La base `carweb` tiene **16 tablas**. `document_counters` no tiene llaves foráneas, por eso no aparece en el diagrama. Muchas reglas de negocio se aplican en la propia base: si el código se equivoca, MySQL rechaza el dato.

```mermaid
erDiagram
    staff ||--o{ appointments : "atiende o decide"
    cars |o--o{ appointments : "es el tema de"
    appointments ||--o| test_drives : "origina"
    staff ||--o{ test_drives : "acompaña"
    cars ||--o{ test_drives : "se maneja en"
    cars ||--o{ inspections : "se inspecciona en"
    cars |o--o{ spare_parts : "dona"
    cars |o--o{ stock_movements : "entra o sale"
    spare_parts |o--o{ stock_movements : "entra o sale"
    staff ||--o{ stock_movements : "registra"
    appointments ||--o{ trades : "inicia"
    staff ||--o{ trades : "es responsable o aprueba"
    cars |o--o{ trades : "se opera en"
    spare_parts |o--o{ trades : "se vende en"
    trades ||--o{ documents : "requiere"
    trades ||--o| contracts : "tiene"
    trades ||--o| receipts : "produce"
    trades ||--o| price_breakdowns : "tiene"
    trades ||--o{ trade_logs : "registra"
    appointments ||--o{ appointment_logs : "registra"
    staff ||--o{ notifications : "recibe"
```

### Tabla por tabla

| Tabla (`schema.sql`) | Para qué sirve | Columnas clave | Se relaciona con | Reglas | ¿La usa el código? |
| --- | --- | --- | --- | --- | --- |
| `staff` (29) | Personal con acceso | `staff_id`, `email`, `password_hash`, `role`, `failed_attempts`, `locked_until` | Citas, pruebas, operaciones, movimientos, notificaciones | `UNIQUE(email)`, `ENUM role ('Employee','Manager')`, `UNIQUE(staff_id, role)` para las llaves compuestas | Sí: login (con bloqueo por intentos), personal y asignación de empleados |
| `cars` (53) | Inventario de autos | `vin`, `plates`, `brand`, `model`, `status`, `sale_price`, `photos` (JSON), `inventory_status` | Casi todas | `UNIQUE(vin)`, `UNIQUE(plates)`, `CHECK year 1990–2100`, `CHECK` precios > 0, 7 estados ENUM, índices de catálogo | Sí: catálogo, inventario, ofertas |
| `spare_parts` (96) | Refacciones | `part_id`, `car_id`, `brand`, `model`, `price`, `inventory_status` | `cars`, `stock_movements`, `trades` | `CHECK price > 0` | Sí: catálogo y alta |
| `stock_movements` (121) | Bitácora de entradas y salidas | `car_id` o `spare_part_id`, `manager_id`, `movement_type`, `reason` | `cars`, `spare_parts`, `staff` | `CHECK` exactamente un artículo, `manager_role = 'Manager'`, llave compuesta a `staff(staff_id, role)`, **triggers que impiden UPDATE y DELETE** | Sí: al aprobar una operación (auto), al registrar un movimiento de refacción como Gerente y en la vista del gerente |
| `appointments` (155) | Citas; **único lugar con datos del cliente** | `client_name`, `client_email`, `manage_token_hash`, `appointment_type`, `appointment_datetime`, `status` | `staff`, `cars`, pruebas, operaciones, bitácora | `UNIQUE(manage_token_hash)`, `UNIQUE(client_email, appointment_datetime)`, 4 tipos y 6 estados ENUM | Sí |
| `test_drives` (200) | Pruebas de manejo | `appointment_id`, `employee_id`, `car_id`, `schedule_start`, `schedule_end` | `appointments` (1 a 1), `staff`, `cars` | `UNIQUE(appointment_id)`, `CHECK end > start`, índice `(car_id, schedule_start)` | Sí |
| `inspections` (234) | Inspecciones mecánicas y de carrocería | `car_id`, tres condiciones, `result` | `cars` | ENUM de condiciones y resultado | Sí: se registra desde la operación (mínimo del Flujo 5); el resultado decide a dónde va el auto de una venta |
| `trades` (261) | Operaciones de compra o venta | `appointment_id`, `employee_id`, `manager_id`, `car_id` o `spare_part_id`, `trade_type`, `status`, precios, `reserved_until`, `is_active`, `active_car_id` | Citas, personal, autos, refacciones, documentos, contratos, recibos, desglose, bitácora | Columna generada `active_car_id` + `UNIQUE` (un auto, una operación activa), `CHECK` un solo artículo, refacción solo en compra, precios > 0, reserva ≤ 72 h; `payment_method` ENUM (`Cash`, `Bank transfer`, `Financing`). Flujo 6: `payment_reference`, `price_override`, `manager_comments`, `rejection_reason`, `cancel_reason`, `registered_at` y `decided_at` | Sí: compras, ofertas de venta, vista del cliente y del personal, registro y decisión (Flujo 6), tarea de reservas |
| `documents` (334) | Papeles de cada operación | `trade_id`, `document_type`, `status`, `file_path` | `trades` | `UNIQUE(trade_id, document_type)`, **única FK con `ON DELETE CASCADE`** | Sí: se crean como `Pending` (2 en compra, 5 en venta) y el personal los marca `Received` o `Rejected`; `file_path` no se usa porque no se suben archivos |
| `contracts` (357) | Contrato de cada operación | `contract_number` (PK, `CT-2026-0001`), `trade_id`, `generated_at`, `pdf_path` | `trades` (1 a 1) | `UNIQUE(trade_id)` | Sí: se crea al registrar; regenerar conserva el número |
| `receipts` (375) | Recibo de cada operación | `receipt_number` (PK), `trade_id`, `amount` | `trades` (1 a 1) | `UNIQUE(trade_id)`, `CHECK amount > 0`, índice por fecha | Sí: se crea al aprobar; también se consulta en solo lectura |
| `price_breakdowns` (396) | Cómo se calculó el precio final | `trade_id`, ajustes, `final_price` | `trades` (1 a 1) | `UNIQUE(trade_id)`, `CHECK final_price > 0` | Sí: se guarda en cada compra y oferta (`INSERT ... ON DUPLICATE KEY UPDATE`); solo totales, no línea por línea |
| `document_counters` (421) | Último número de contrato y de recibo por año | `counter_name` (`contract` o `receipt`), `counter_year`, `last_number` | Ninguna | PK compuesta `(counter_name, counter_year)` | Sí: `nextNumber` toma el siguiente dentro de la transacción |
| `trade_logs` (452) | Bitácora de ofertas y cambios de precio del cliente | `client_email`, `trade_id`, `action`, precios | `trades` | ENUM `action` | Sí: ofertas de venta y cambios de precio pedido |
| `appointment_logs` (472) | Bitácora de cambios del cliente en sus citas | `client_email`, `appointment_id`, `action`, fechas anterior y nueva | `appointments` | ENUM `action ('Created','Modified','Cancelled')` | Sí: modificar y cancelar, también al cancelar una solicitud (no se registra `Created`) |
| `notifications` (492) | Avisos para el personal | `staff_id`, `message`, `is_read` | `staff` | — | Se escriben; **ninguna pantalla las muestra** |

### Fichas de conceptos de base de datos

#### Llave foránea (FOREIGN KEY)

> **En una frase:** una columna que solo puede apuntar a una fila que de verdad existe en otra tabla.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una restricción que obliga a que el valor de una columna exista como llave primaria (o única) en otra tabla. Así se mantiene la integridad referencial. |
| **¿Qué hace en CarWeb?** | Une citas con autos y personal, operaciones con citas, etc. Además, dos llaves **compuestas** `(manager_id, manager_role) → staff(staff_id, role)` garantizan que quien aprueba una operación o registra un movimiento sea un Gerente. |
| **¿Cómo funciona?** | Al insertar o actualizar, MySQL busca el valor en la tabla padre; si no existe, rechaza con error 1452. Si la columna es `NULL`, no se revisa (por eso `trades.manager_id` puede quedar vacío hasta la decisión). |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/sql/schema.sql:108`, `135-142`, `178-183`, `307-319`; el código depende de ellas, por ejemplo al borrar personal con historial (`ER_ROW_IS_REFERENCED_2` en `catchConflict`, `services/user.service.ts:21-30`). |
| **¿Qué pasa si se borra?** | La app sigue funcionando, pero podrían quedar citas que apuntan a autos inexistentes o un Empleado aprobando operaciones (fallo silencioso). `deleteStaff` borraría personal con historial en vez de responder 409. |
| **¿Cómo se haría en otra tecnología?** | En SQLite, igual con `REFERENCES`, activando `PRAGMA foreign_keys = ON`. |

**En el código de CarWeb:**

```sql
-- CarWebCode/sql/schema.sql (líneas 139–142)
  CONSTRAINT chk_stock_movements_manager_role CHECK (manager_role = 'Manager'),
  -- Composite key: the referenced staff row must have role 'Manager'.
  CONSTRAINT fk_stock_movements_manager FOREIGN KEY (manager_id, manager_role) REFERENCES staff (staff_id, role)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
```

**Alternativa básica (SQLite):**

```sql
PRAGMA foreign_keys = ON;
CREATE TABLE staff (staff_id INTEGER PRIMARY KEY, role TEXT NOT NULL,
                    UNIQUE (staff_id, role));
CREATE TABLE stock_movements (
  movement_id  INTEGER PRIMARY KEY,
  manager_id   INTEGER NOT NULL,
  manager_role TEXT NOT NULL DEFAULT 'Manager' CHECK (manager_role = 'Manager'),
  FOREIGN KEY (manager_id, manager_role) REFERENCES staff (staff_id, role)
);
```

#### Transacción

> **En una frase:** un grupo de cambios que se guarda completo o no se guarda nada.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una unidad de trabajo con propiedades ACID: atómica, consistente, aislada y durable. Se abre con `BEGIN`, se confirma con `COMMIT` o se deshace con `ROLLBACK`. |
| **¿Qué hace en CarWeb?** | Protege operaciones de varios pasos: crear cita, mover o cancelar cita (cambio + notificación + bitácora), crear oferta de venta (auto + cita + operación + notificación + bitácora), agendar prueba, registrar movimiento, liberar reservas, registrar una operación con su contrato y aprobarla (operación + auto + movimiento + recibo). |
| **¿Cómo funciona?** | Todo pasa por `withTransaction(work)` (`utils/transaction.ts:8-22`): <br>1. `pool.getConnection()` toma una conexión propia. <br>2. `beginTransaction()`. <br>3. Ejecuta `work(conn)`; dentro, `SELECT ... FOR UPDATE` bloquea las filas que se van a cambiar. <br>4. Si `work` lanza un error, `rollback()` y lo vuelve a lanzar; si no, `commit()`. <br>5. `release()` en `finally`. |
| **¿Dónde y cómo se utiliza?** | En `backend/src/services/`: `appointment.service.ts` (crear, cambiar estado, mover y cancelar), `testDrive.service.ts:9`, `sparePart.service.ts:52`, `purchaseRequest.service.ts:57`, `saleOffer.service.ts:64` y `156`, `trade.service.ts:283` y `327` (cancelar la solicitud y liberar reservas), `contract.service.ts:239` y todas las acciones de `tradeClosing.service.ts`. |
| **¿Qué pasa si se borra?** | La app parece funcionar, pero un error a la mitad dejaría datos a medias: por ejemplo, un auto insertado sin su operación, o una cita movida sin bitácora (fallo silencioso). Sin `FOR UPDATE`, dos personas podrían reservar el mismo horario. |
| **¿Cómo se haría en otra tecnología?** | En Python con `sqlite3`, usando la conexión como `with` (hace `commit` o `rollback` solo). |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/utils/transaction.ts (líneas 4–22)
/**
 * Runs `work` inside one database transaction: commits if it finishes,
 * rolls everything back if it throws (and rethrows the error).
 */
export async function withTransaction<T>(work: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
```

**Alternativa básica (Python + sqlite3):**

```python
import sqlite3
db = sqlite3.connect("carweb.db")

def cancel_appointment(appointment_id, email, reason):
    with db:  # BEGIN ... COMMIT, o ROLLBACK si hay excepción
        db.execute("UPDATE appointments SET status = 'Cancelled', cancel_reason = ? "
                   "WHERE appointment_id = ?", (reason, appointment_id))
        db.execute("INSERT INTO appointment_logs (client_email, appointment_id, action) "
                   "VALUES (?, ?, 'Cancelled')", (email, appointment_id))
```

#### Restricción CHECK

> **En una frase:** una condición que cada fila debe cumplir o MySQL la rechaza.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una regla booleana sobre las columnas de una fila. MySQL solo la aplica desde la versión 8.0.16. |
| **¿Qué hace en CarWeb?** | Años entre 1990 y 2100, precios positivos, fin de prueba después del inicio, un solo artículo por operación o movimiento, refacciones solo en compras y reserva de máximo 72 horas. |
| **¿Cómo funciona?** | En cada `INSERT` o `UPDATE`, MySQL evalúa la condición; si da falso, lanza el error 3819. Un CHECK no puede usar `NOW()`, por eso el límite de 72 horas se mide contra `trade_date`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/sql/schema.sql:82-86`, `107`, `134`, `215-216`, `296-306`, `384`, `409`; `sql/checks.sql` contiene pruebas que **deben fallar**. |
| **¿Qué pasa si se borra?** | Nada truena: la base aceptaría datos imposibles si el validador del backend tuviera un hueco (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | En SQLite, la misma sintaxis `CHECK (...)`. |

**En el código de CarWeb:**

```sql
-- CarWebCode/sql/schema.sql (líneas 295–306)
  -- Exactly one item per trade: a car OR a spare part.
  CONSTRAINT chk_trades_one_item CHECK ((car_id IS NULL) <> (spare_part_id IS NULL)),
  -- The dealership never buys spare parts from customers: a spare part trade is a Purchase.
  CONSTRAINT chk_trades_spare_part_purchase CHECK (spare_part_id IS NULL OR trade_type = 'Purchase'),
  -- ...
  CONSTRAINT chk_trades_reserved_until CHECK (
    reserved_until IS NULL
    OR (reserved_until > trade_date AND reserved_until <= trade_date + INTERVAL 72 HOUR)
  ),
```

**Alternativa básica (SQLite):**

```sql
CREATE TABLE trades (
  trade_id      INTEGER PRIMARY KEY,
  car_id        INTEGER,
  spare_part_id INTEGER,
  trade_type    TEXT NOT NULL CHECK (trade_type IN ('Purchase', 'Sale')),
  price         REAL CHECK (price IS NULL OR price > 0),
  CHECK ((car_id IS NULL) <> (spare_part_id IS NULL)),
  CHECK (spare_part_id IS NULL OR trade_type = 'Purchase')
);
```

#### Trigger (`stock_movements` de solo inserción)

> **En una frase:** código que MySQL ejecuta solo cuando ocurre un evento en una tabla.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un procedimiento asociado a una tabla que se dispara antes o después de un `INSERT`, `UPDATE` o `DELETE`. |
| **¿Qué hace en CarWeb?** | Dos *triggers* hacen que `stock_movements` sea de **solo inserción**: cualquier `UPDATE` o `DELETE` falla. Un error se corrige registrando el movimiento contrario. |
| **¿Cómo funciona?** | `BEFORE UPDATE` y `BEFORE DELETE` ejecutan `SIGNAL SQLSTATE '45000'`, que aborta la sentencia con el mensaje definido. Al tener una sola sentencia no necesitan `DELIMITER`, así que funcionan con "Execute All". |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/sql/schema.sql:435-443`; ninguna parte del backend intenta editar movimientos. |
| **¿Qué pasa si se borra?** | Todo sigue funcionando, pero alguien con acceso a la base podría borrar o cambiar el historial de inventario sin dejar rastro (fallo silencioso de auditoría). |
| **¿Cómo se haría en otra tecnología?** | En SQLite, con `CREATE TRIGGER ... BEGIN SELECT RAISE(ABORT, '...'); END`. |

**En el código de CarWeb:**

```sql
-- CarWebCode/sql/schema.sql (líneas 435–443)
CREATE TRIGGER trg_stock_movements_no_update
  BEFORE UPDATE ON stock_movements FOR EACH ROW
  SIGNAL SQLSTATE '45000'
    SET MESSAGE_TEXT = 'Stock movements cannot be edited; record an opposite movement instead';

CREATE TRIGGER trg_stock_movements_no_delete
  BEFORE DELETE ON stock_movements FOR EACH ROW
  SIGNAL SQLSTATE '45000'
    SET MESSAGE_TEXT = 'Stock movements cannot be deleted; record an opposite movement instead';
```

**Alternativa básica (SQLite):**

```sql
CREATE TRIGGER stock_movements_no_update
BEFORE UPDATE ON stock_movements
BEGIN
  SELECT RAISE(ABORT, 'Stock movements cannot be edited');
END;

CREATE TRIGGER stock_movements_no_delete
BEFORE DELETE ON stock_movements
BEGIN
  SELECT RAISE(ABORT, 'Stock movements cannot be deleted');
END;
```

#### Columna generada (`trades.active_car_id`)

> **En una frase:** una columna cuyo valor calcula MySQL a partir de otras columnas.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una columna `GENERATED ALWAYS AS (expresión)`. Si es `STORED`, el valor se guarda en disco y se puede indexar. |
| **¿Qué hace en CarWeb?** | Garantiza que **un auto tenga como máximo una operación activa**. MySQL no tiene índices parciales ("único solo si está activo"), así que se simula con esta columna. |
| **¿Cómo funciona?** | 1. `active_car_id = IF(is_active, car_id, NULL)`. <br>2. Tiene un índice `UNIQUE`. <br>3. `UNIQUE` permite muchos `NULL`, así que las operaciones inactivas no chocan. <br>4. Una segunda operación activa para el mismo auto produce el error 1062 (`ER_DUP_ENTRY`). |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/sql/schema.sql:287-294`; probado en `sql/checks.sql` (bloque 2). El código también revisa `is_active` en `hasOperationInProgress` (`services/car.service.ts:124-128`). |
| **¿Qué pasa si se borra?** | Nada truena, pero dos clientes podrían tener operaciones activas sobre el mismo auto al mismo tiempo (fallo silencioso de concurrencia). |
| **¿Cómo se haría en otra tecnología?** | En SQLite o PostgreSQL, con un índice único parcial: `CREATE UNIQUE INDEX ... WHERE is_active = 1`. |

**En el código de CarWeb:**

```sql
-- CarWebCode/sql/schema.sql (líneas 287–294)
  -- MySQL has no partial indexes. This column holds car_id only while the trade
  -- is active (NULL otherwise); a UNIQUE index on it allows many NULLs, so a car
  -- can have many inactive trades but only ONE active trade.
  active_car_id    INT UNSIGNED GENERATED ALWAYS AS (IF(is_active, car_id, NULL)) STORED,
  created_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT pk_trades PRIMARY KEY (trade_id),
  CONSTRAINT uq_trades_active_car_id UNIQUE (active_car_id),
```

**Alternativa básica (SQLite, índice parcial):**

```sql
CREATE TABLE trades (
  trade_id  INTEGER PRIMARY KEY,
  car_id    INTEGER,
  is_active INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX uq_trades_active_car
  ON trades (car_id)
  WHERE is_active = 1;
```

#### Índice

> **En una frase:** una estructura ordenada que permite encontrar filas sin leer toda la tabla.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un árbol B que MySQL mantiene ordenado por una o más columnas. Acelera `WHERE`, `ORDER BY` y `JOIN`; hace un poco más lentas las escrituras. |
| **¿Qué hace en CarWeb?** | `idx_cars_status_created_at` sirve al catálogo (disponibles, más nuevos primero); `idx_cars_brand_model`, al filtro por marca y modelo; `idx_test_drives_car_id_schedule_start`, a la detección de traslapes; `idx_receipts_issue_date`, a reportes por fecha. |
| **¿Cómo funciona?** | En un índice compuesto `(a, b)`, MySQL puede usarlo para buscar por `a` o por `a` y `b`, pero no solo por `b` (regla del prefijo izquierdo). Cada `UNIQUE` y llave foránea crea su propio índice. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/sql/schema.sql:87-88`, `110-111`, `143-146`, `184-191`, `224-226`, `320-326`, `387`. |
| **¿Qué pasa si se borra?** | Los resultados no cambian; con pocos datos no se nota. Con miles de autos, el catálogo y la búsqueda de traslapes se vuelven lentos (fallo silencioso de rendimiento). |
| **¿Cómo se haría en otra tecnología?** | En SQLite, con `CREATE INDEX`. |

**En el código de CarWeb:**

```sql
-- CarWebCode/sql/schema.sql (líneas 87–88 y 225–226)
  INDEX idx_cars_status_created_at (status, created_at),  -- public catalog, newest first
  INDEX idx_cars_brand_model (brand, model)               -- brand/model filter (US-04)
  -- ...
  -- Also covers the car_id foreign key. Used to detect overlapping schedules.
  INDEX idx_test_drives_car_id_schedule_start (car_id, schedule_start)
```

**Alternativa básica (SQLite):**

```sql
CREATE INDEX idx_cars_status_created_at ON cars (status, created_at);
CREATE INDEX idx_cars_brand_model ON cars (brand, model);
CREATE INDEX idx_test_drives_car_schedule ON test_drives (car_id, schedule_start);
```

#### `ON DELETE RESTRICT` frente a `ON DELETE CASCADE`

> **En una frase:** qué hace la base con los hijos cuando se intenta borrar al padre.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Acciones referenciales de una llave foránea. `RESTRICT` impide borrar al padre si tiene hijos; `CASCADE` borra a los hijos junto con el padre. |
| **¿Qué hace en CarWeb?** | Casi todo es `RESTRICT`: un registro con historial no se puede borrar. La única excepción es `documents.trade_id` con `CASCADE`: los documentos pertenecen a su operación. |
| **¿Cómo funciona?** | Con `RESTRICT`, el `DELETE` del padre falla con el error 1451 (`ER_ROW_IS_REFERENCED_2`). Con `CASCADE`, MySQL borra los hijos en la misma sentencia. MySQL prohíbe `CASCADE` en columnas usadas por un CHECK o una columna generada (error 3823), otra razón para preferir `RESTRICT`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/sql/schema.sql:10-14` (explicación), `348-349` (CASCADE). En el código: `deleteStaff` traduce el error 1451 a 409 (`catchConflict` en `services/user.service.ts:21-30` y `117-124`); los autos usan baja lógica (`Out of stock`) en vez de `DELETE` (`deleteCar`, `services/car.service.ts:208-216`). |
| **¿Qué pasa si se borra?** | Si se quita `RESTRICT` (y queda la acción por defecto, que en InnoDB también restringe), no cambia nada. Si se cambia a `CASCADE` en `staff`, borrar a un empleado borraría sus citas y operaciones (pérdida de historial). |
| **¿Cómo se haría en otra tecnología?** | En SQLite, la misma sintaxis `ON DELETE RESTRICT` u `ON DELETE CASCADE`. |

**En el código de CarWeb:**

```sql
-- CarWebCode/sql/schema.sql (líneas 346–349)
  -- The only CASCADE in the schema: documents belong to their trade.
  -- Allowed because trade_id is not used by any CHECK or generated column.
  CONSTRAINT fk_documents_trade FOREIGN KEY (trade_id) REFERENCES trades (trade_id)
    ON DELETE CASCADE ON UPDATE RESTRICT
```

**Alternativa básica (SQLite):**

```sql
PRAGMA foreign_keys = ON;
CREATE TABLE documents (
  document_id INTEGER PRIMARY KEY,
  trade_id    INTEGER NOT NULL REFERENCES trades (trade_id) ON DELETE CASCADE
);
CREATE TABLE contracts (
  contract_number TEXT PRIMARY KEY,
  trade_id        INTEGER NOT NULL UNIQUE REFERENCES trades (trade_id) ON DELETE RESTRICT
);
```

> **Para la presentación:** "No confiamos solo en el backend: la base también defiende las reglas. Por ejemplo, la columna generada `active_car_id` con UNIQUE impide dos operaciones activas sobre el mismo auto, aunque lleguen dos peticiones al mismo tiempo."

---

## 6. Flujos funcionales

Cada flujo junta varias historias de usuario. Los archivos de historias en `Documentation/UserStories/` no traen número (US-xx), así que la relación número-historia se tomó de la tabla de flujos del equipo y del nombre de cada historia. Desde la limpieza, `UserStories/` solo tiene las historias del personal (`Employee` y `Manager`); las del lado cliente se quitaron de la documentación, pero su código sigue funcionando.

| Flujo | Estado en el código |
| --- | --- |
| 1. Acceso del personal y catálogo | **Completo**, con bloqueo tras 3 intentos y límite por IP |
| 2. Inventario completo | **Incompleto**: el alta y edición de autos funcionan; un Empleado no puede registrar movimientos de refacciones, los de autos no se registran a mano y no hay totales |
| 3. Citas | **Completo**; los correos solo se escriben en el log |
| 4. Solicitud de compra-venta y precio | **Completo**: motor de precios, compra con reserva de 72 h, oferta de venta, desglose y cancelación |
| 5. Atención en la agencia | **Incompleto**: agendar pruebas de manejo y lo mínimo que necesita el Flujo 6 (cita atendida, documentos e inspección) |
| 6. Cierre de la operación | **Completo para autos**: registro, contrato en PDF, aprobación, rechazo, devolución y cancelación; los correos solo se escriben en el log |
| 7. Refacciones, recibos e ingresos | **Incompleto**: catálogo y alta de refacciones; no hay compra ni reporte de ingresos |

### 6.1 Flujo 1: acceso del personal y catálogo

**Historias:** US-02 (iniciar sesión), US-03 (ver catálogo), US-05 (ver detalle de un auto) y parte de US-20 (portal del gerente). Incluye la administración de personal y el perfil propio. **Actores:** cliente, Empleado y Gerente. **Qué logra el usuario:** el cliente navega el catálogo y abre el detalle de un auto sin cuenta. El personal inicia sesión y llega a su portal según su rol; el gerente además da de alta, edita y da de baja al personal.

**Pasos (inicio de sesión):**

1. `LoginComponent.login` envía correo y contraseña (`pages/login/login.component.ts:24-44`).
2. `AuthService.login` llama a `UserService.login` → `POST /api/v1/users/login` (`services/auth.service.ts:29-35`).
3. `loginLimiter` revisa que esa IP no lleve 10 fallos en 15 minutos (si no, 429) (`middlewares/rateLimit.ts:23-31`).
4. `loginRules` exige correo y contraseña (si falta uno, 400) (`validators/user.validators.ts:12-16`).
5. `login` de `services/user.service.ts` busca el correo con SQL parametrizado; la misma consulta dice si la cuenta está bloqueada (`user.service.ts:34-40`). Bloqueada → 423 (`user.service.ts:43-45`).
6. Compara la contraseña con `bcrypt.compare`; si falla, suma un fallo (el tercero bloquea la cuenta 15 minutos) y responde 401 con el mensaje genérico "Invalid email or password." (`user.service.ts:46-59`). Si acierta, reinicia el contador (`user.service.ts:62`).
7. Firma un JWT con `sub = staff_id`, `role` y 8 horas de vigencia (`user.service.ts:63-66`).
8. `AuthService.save` guarda usuario y token en el *signal* `session` y en `sessionStorage` (`auth.service.ts:41-46`).
9. El componente navega a `/manager` o `/employee` según `isManager()` e `isEmployee()` (`login.component.ts:40`); los *guards* protegen esas rutas.

**Pasos (catálogo y detalle):**

1. `CarCatalogComponent` lee `?page` y `?search` como `input()` y pide `GET /api/v1/cars` con `rxResource` (`car-catalog.component.ts:28-31`).
2. `catalogRules` valida página y filtros (`validators/car.validators.ts:21`); `listCatalog` del controlador los pasa al servicio.
3. `catalogCondition` arma el `WHERE`: solo `Available`, `In stock` y con `sale_price` (`services/car.service.ts:26-42`). `paginate` agrega `LIMIT 20 OFFSET …` y cuenta el total (`car.service.ts:13-18`).
4. En el detalle, `getCatalogCar` devuelve el auto **en cualquier estado** con `isAvailable` (`car.service.ts:57-58`). La página vuelve a consultar cada 30 segundos para avisar si se vendió (`car-detail.component.ts:114-115`).

```mermaid
sequenceDiagram
    actor Personal
    participant Login as LoginComponent
    participant Auth as AuthService
    participant Users as UserService (Angular)
    participant API as user.routes POST /login con loginLimiter y loginRules
    participant Svc as login (user.service)
    participant DB as MySQL staff

    Personal->>Login: correo y contraseña
    Login->>Auth: login(credenciales)
    Auth->>Users: login(credenciales)
    Users->>API: POST /api/v1/users/login
    API->>Svc: login(email, password)
    Svc->>DB: SELECT ... is_locked FROM staff WHERE email = ?
    DB-->>Svc: fila con password_hash e is_locked
    Svc->>Svc: 423 si está bloqueada
    Svc->>Svc: bcrypt.compare
    Svc->>DB: UPDATE failed_attempts y locked_until
    Svc->>Svc: jwt.sign 8h
    Svc-->>Users: 200 token y user
    Users-->>Auth: respuesta
    Auth->>Auth: save(session) en sessionStorage
    Auth-->>Login: respuesta
    Login->>Login: navigate a /manager o /employee
```

**Endpoints:**

| Método | Ruta | Quién | Qué hace | Controlador |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/users/login` | Público (límite por IP) | Inicia sesión y devuelve JWT; bloquea tras 3 fallos | `controllers/user.controller.ts:5` (`login`) |
| GET | `/api/v1/users?search=` | Gerente | Lista personal; busca por nombre o id | `user.controller.ts:9` (`listStaff`) |
| POST | `/api/v1/users` | Gerente | Registra personal (hash bcrypt) | `user.controller.ts:12` (`registerStaff`) |
| PUT | `/api/v1/users/:id` | Gerente | Edita datos, rol y contraseña opcional | `user.controller.ts:15` (`updateStaff`) |
| DELETE | `/api/v1/users/:id` | Gerente | Borra personal (no a sí mismo; 409 si tiene historial) | `user.controller.ts:20` (`deleteStaff`) |
| GET | `/api/v1/users/me/profile` | Empleado o Gerente | Lee el perfil propio | `user.controller.ts:24` (`getOwnProfile`) |
| PUT | `/api/v1/users/me/profile` | Empleado o Gerente | Edita el perfil propio (sin cambiar rol) | `user.controller.ts:27` (`updateOwnProfile`) |
| GET | `/api/v1/cars?page=&search=&brand=&model=` | Público | Catálogo paginado con filtros | `controllers/car.controller.ts:6` (`listCatalog`) |
| GET | `/api/v1/cars/:id` | Público | Detalle del auto con `isAvailable` | `car.controller.ts:10` (`getCatalogCar`) |

**Reglas de negocio:**

| Regla | Dónde |
| --- | --- |
| Mensaje genérico de credenciales inválidas, sin decir qué campo falló | `services/user.service.ts:46-59` (`login`) |
| El token dura 8 horas | `user.service.ts:66` |
| 3 fallos seguidos bloquean la cuenta 15 minutos (423); un acierto reinicia el contador | `user.service.ts:8-9` (`MAX_FAILED_LOGINS`, `LOCKOUT_MINUTES`) y `43-62` |
| Una contraseña nueva puesta por el gerente desbloquea la cuenta | `user.service.ts:104-108` (`updateStaff`) |
| Máximo 10 inicios de sesión fallidos cada 15 minutos por IP (429) | `middlewares/rateLimit.ts:23-31` (`loginLimiter`) |
| Contraseña de al menos 8 caracteres al registrar o cambiar | `validators/user.validators.ts:6-8` |
| Un gerente no puede borrar su propia cuenta | `user.service.ts:117-118` (`deleteStaff`) |
| Correo repetido o personal con historial → 409 | `user.service.ts:21-30` (`catchConflict`) |
| El perfil propio no permite cambiar el rol | `updateOwnProfileRules` no tiene regla para `role` (`user.validators.ts:20`), así que `matchedData` nunca lo trae |
| El catálogo solo muestra autos disponibles, en existencia y con precio | `services/car.service.ts:26-42` (`catalogCondition`) |
| 20 autos por página | `car.service.ts:7` (`PAGE_SIZE`) |
| La búsqueda exige que cada palabra aparezca en marca o modelo; `%` y `_` se toman literal | `car.service.ts:10` (`escapeLike`) y `37-40` |
| El detalle nunca expone VIN, placas ni precio de compra | `car.service.ts:58-64` (`getCatalogCar` no los selecciona) |

**Archivos involucrados:**

| Capa | Archivos |
| --- | --- |
| Frontend | `pages/login/`, `pages/home/`, `pages/car-catalog/`, `pages/car-detail/`, `pages/employee-home/`, `pages/manager-home/`, `pages/employee-profile/`, `pages/staff-management/`, `components/site-header/`, `components/search-bar/`, `components/car-card/`, `components/portal-header/`, `components/quick-access-sidebar/`, `directives/img-fallback.directive.ts`, `services/auth.service.ts`, `services/user.service.ts`, `services/car.service.ts`, `guards/role.guard.ts` |
| Backend | `routes/user.routes.ts`, `validators/user.validators.ts`, `controllers/user.controller.ts`, `services/user.service.ts`, `middlewares/rateLimit.ts`, `routes/car.routes.ts`, `validators/car.validators.ts`, `controllers/car.controller.ts`, `services/car.service.ts`, `models/car.model.ts`, `middlewares/auth.middleware.ts` |
| Base de datos | `staff` (con `failed_attempts` y `locked_until`), `cars`; migración `sql/migrations/005_login_lockout.sql` |

**Pruebas:** `tests/login.test.ts` (4: token con la contraseña correcta, 401 con una incorrecta, 423 con la cuenta bloqueada y 400 sin correo o contraseña) y `tests/cars.test.ts` (5: paginación, página inválida, detalle con `isAvailable`, 404 y el inventario solo para gerentes).

**Si te preguntan…**

- **¿Qué pasa si alguien edita su rol en `sessionStorage` y pone `manager`?** El *guard* lo deja ver la pantalla, pero cada petición lleva el JWT, cuyo rol está **firmado** con `JWT_SECRET`. `authenticateToken` lee el rol del token, no del navegador, y `managerOnly` responde 403.
- **¿Por qué el mismo mensaje para correo y contraseña incorrectos?** Para no revelar qué correos existen (enumeración de usuarios). La excepción es la cuenta bloqueada, que responde 423 para que el empleado sepa qué pasa; eso solo ocurre con correos que existen.
- **¿Cómo se frena la fuerza bruta?** Con dos barreras. Por **cuenta**: 3 fallos seguidos bloquean 15 minutos, aunque el atacante cambie de IP. Por **IP**: 10 fallos cada 15 minutos, aunque el atacante pruebe muchas cuentas. El bloqueo usa el reloj de MySQL (`NOW()`) y un solo `UPDATE` atómico, así que dos intentos simultáneos no se "saltan" el contador.
- **¿Por qué el detalle devuelve autos vendidos?** Para que quien abrió la página antes de la venta vea el aviso "ya no está disponible" en lugar de un 404 (`car.service.ts:57`).

### 6.2 Flujo 2: inventario completo

> **Incompleto.** Funciona el alta, edición, cambio de precio y baja lógica de autos (US-20) y el filtro por marca y modelo del catálogo (US-04). Falta: totales por estado y valor del inventario (US-21), y registrar a mano movimientos de **autos** (US-22). El movimiento automático del auto al aprobar una operación **ya existe** (ver 6.6). El registro de movimientos de **refacciones** funciona para el Gerente; a un Empleado le responde 500 (ver "Si te preguntan").

**Historias:** US-20 (registrar y actualizar inventario), US-21 (consultar inventario), US-22 (entradas y salidas), US-04 (filtrar por marca y modelo). **Actores:** Gerente (y Empleado para movimientos de refacciones). **Qué logra el usuario:** el gerente mantiene al día los autos del lote desde una sola pantalla. Puede ver también, en solo lectura, las tablas de movimientos, citas, pruebas, inspecciones y operaciones.

**Pasos (editar un auto):**

1. `ManagerInventoryComponent` carga `GET /cars/getAllCars` con `CarService.listInventory` (`manager-inventory.component.ts:47-50`) y filtra en el navegador por texto y estado (`54-64`). El token lo agrega `authInterceptor`.
2. Al guardar, `saveCar` arma el cuerpo y pide confirmación si el precio de venta es menor al de compra (`155-194`).
3. En el backend, `managerOnly` revisa el JWT y el rol (`routes/car.routes.ts:11`).
4. `updateCarRules` valida cada campo (`validators/car.validators.ts:26-42`).
5. `updateCar` del servicio aplica los valores por defecto y la regla del precio (`prepareCar`), revisa que el auto exista y esté `In stock`, y si cambia el estado y tiene una operación activa responde 409 (`services/car.service.ts:180-186`).
6. Ejecuta el `UPDATE` parametrizado; un VIN o placas repetidos responden 409 (`car.service.ts:187-195`).

```mermaid
sequenceDiagram
    actor Gerente
    participant Inv as ManagerInventoryComponent
    participant CSvc as CarService (Angular)
    participant MW as managerOnly
    participant Val as updateCarRules + validate
    participant Ctl as car.controller updateCar
    participant Svc as car.service updateCar
    participant DB as MySQL cars y trades

    Gerente->>Inv: edita y guarda
    Inv->>CSvc: updateCar(id, car)
    CSvc->>MW: PUT /api/v1/cars/updateCar/:id con Bearer
    MW->>Val: next() si es gerente
    Val-->>Ctl: datos limpios o 400
    Ctl->>Svc: updateCar(id, matchedData)
    Svc->>DB: SELECT status FROM cars
    Svc->>DB: SELECT trade activo si cambia el estado
    Svc->>DB: UPDATE cars SET ...
    Ctl-->>CSvc: 200 car has been updated
    CSvc-->>Inv: respuesta
    Inv->>Inv: cars.reload()
```

**Endpoints:**

| Método | Ruta | Quién | Qué hace | Controlador |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/cars/getAllCars?includeOutOfStock=true` | Gerente | Todo el inventario en `camelCase` | `controllers/car.controller.ts:15` (`listInventory`) |
| POST | `/api/v1/cars/createCar` | Gerente | Alta de auto | `car.controller.ts:18` (`createCar`) |
| PUT | `/api/v1/cars/updateCar/:id` | Gerente | Reemplaza los datos del auto | `car.controller.ts:22` (`updateCar`) |
| PATCH | `/api/v1/cars/updatePrice/:id` | Gerente | Cambia solo el precio de venta | `car.controller.ts:27` (`updatePrice`) |
| DELETE | `/api/v1/cars/deleteCar/:id` | Gerente | Baja lógica (`Out of stock`) | `car.controller.ts:32` (`deleteCar`) |
| POST | `/api/v1/spare-parts/:id/stock-movements` | Empleado o Gerente | Entrada o salida de una refacción | `controllers/sparePart.controller.ts:16` (`createStockMovement`) |
| GET | `/api/v1/manager/data/:table` | Gerente | Lee una de 8 tablas permitidas | `controllers/managerData.controller.ts:4` (`list`) |

**Reglas de negocio:**

| Regla | Dónde |
| --- | --- |
| VIN de 17 caracteres sin I, O ni Q; se guarda en mayúsculas | `validators/car.validators.ts:7-8` (`vin`) |
| Año: número entero; la base solo acepta de 1990 a 2100 | `car.validators.ts:14`, `CHECK chk_cars_year` en `schema.sql:82` |
| Precio de venta menor al de compra solo con `confirmLowerSalePrice: true` | `services/car.service.ts:131-140` (`prepareCar`) y `198-206` (`updateSalePrice`) |
| No se cambia el estado ni se da de baja un auto con operación activa | `car.service.ts:125-128` (`hasOperationInProgress`), `184-186` y `210` |
| La baja es lógica: el auto pasa a `Out of stock` y conserva su historial | `car.service.ts:208-216` (`deleteCar`) |
| VIN o placas repetidos → 409 | `car.service.ts:147-154` (`saveCar`) |
| Una salida solo si la refacción está `In stock`; una entrada solo si está `Out of stock` | `services/sparePart.service.ts:56-58` |
| Solo se pueden leer 8 tablas, con columnas fijas (lista blanca) | `services/managerData.service.ts:6-47` (`TABLES`) y `49-55` (`listTable`) |

**Archivos involucrados:**

| Capa | Archivos |
| --- | --- |
| Frontend | `pages/manager-inventory/`, `pages/manager-table/`, `pages/spare-part-detail/`, `services/car.service.ts`, `services/manager-data.service.ts`, `services/spare-part.service.ts`, `models/inventory.model.ts`, `models/manager-data.model.ts` |
| Backend | `routes/car.routes.ts`, `validators/car.validators.ts`, `controllers/car.controller.ts`, `services/car.service.ts`, `routes/index.ts` (ruta de las tablas), `controllers/managerData.controller.ts`, `services/managerData.service.ts`, `routes/sparePart.routes.ts`, `validators/sparePart.validators.ts`, `controllers/sparePart.controller.ts`, `services/sparePart.service.ts` |
| Base de datos | `cars`, `trades`, `spare_parts`, `stock_movements` y las tablas de solo lectura |

**Pruebas:** `tests/cars.test.ts` comprueba que el inventario responde 401 sin token. El resto del inventario no tiene pruebas automáticas desde la limpieza; se revisó a mano contra MySQL (ver `Documentation/Info.md`, 2026-12-13).

**Si te preguntan…**

- **¿Por qué la baja es "lógica" y no un `DELETE`?** Porque el auto tiene citas, pruebas y operaciones que apuntan a él con `ON DELETE RESTRICT`. Marcarlo `Out of stock` lo saca del catálogo sin perder el historial.
- **¿El registro de movimientos funciona?** Sí, para el Gerente: el del auto al aprobar una operación, el de refacciones y la vista **Stock movements**. Hasta el 2026-12-01, los dos últimos fallaban porque el código usaba `staff_id` y `staff_role`, pero la tabla tiene `manager_id` y `manager_role`. **Pendiente:** la tabla exige que quien registra sea Gerente, pero la ruta deja entrar a Empleados (`staffOnly`, `routes/sparePart.routes.ts:11`). Si un Empleado lo intenta, MySQL lo rechaza, no se guarda nada y la API responde 500.
- **¿Cómo se evita cambiar un auto que se está vendiendo?** Con `hasOperationInProgress`, que busca una operación con `is_active = TRUE`. A nivel base, la columna generada `active_car_id` impide dos operaciones activas.

### 6.3 Flujo 3: citas

> **Completo**, con dos huecos: al agendar una cita normal **no se manda ningún correo** (el enlace con el token se muestra en pantalla) y no se registra la acción `Created` en `appointment_logs`. Desde el Flujo 4, cancelar o rechazar una cita también cancela la solicitud de compra o venta que nació de ella (D9).

**Historias:** US-06 (agendar cita), US-07 (modificar cita), US-08 (cancelar cita), US-13 (aprobar citas). **Actores:** cliente, Empleado y Gerente. **Qué logra el usuario:** el cliente aparta una visita sin llamar y después la mueve o cancela con su enlace. El personal ve todas las citas, las confirma (y queda como responsable), las rechaza o cancela con motivo, o las reprograma.

**Pasos (agendar):** ver el recorrido completo en la [sección 2](#2-cómo-funciona-de-punta-a-punta).

**Pasos (el cliente mueve su cita):**

1. `ManageAppointmentComponent` lee `:id` y `?token` de la URL y pide `GET /appointments/:id/manage` con la cabecera `X-Manage-Token` (`manage-appointment.component.ts:46-54`, `services/appointment.service.ts:59-64`).
2. El backend busca la cita con `manage_token_hash = ?` (el hash SHA-256 del token); si el id o el token no coinciden, responde 404 (`getManagedAppointment`, `services/appointment.service.ts:128-138`).
3. Al enviar la nueva fecha, `modify` revisa el horario de atención en el navegador y llama a `PATCH /appointments/:id/modify` (`manage-appointment.component.ts:98-111`).
4. `modifyRules` valida el token y la fecha: futura, a 30 días como máximo y en horario de atención (`validators/appointment.validators.ts:25`).
5. `modifyAppointment` abre una transacción y bloquea la cita con `FOR UPDATE` (`lockOwnAppointment`, `appointment.service.ts:107-119`); si no está `Pending` o `Confirmed`, responde 409.
6. Rechaza si es una cita de compra y la nueva fecha pasa del fin de la reserva de 72 h (422, regla D3), si faltan menos de 2 horas, si la fecha es la misma o si el horario nuevo está ocupado (409) (`appointment.service.ts:176-202`).
7. Actualiza la fecha, regresa la cita a `Pending`, notifica al empleado y escribe la bitácora; luego `COMMIT` (`appointment.service.ts:204-209`).

```mermaid
sequenceDiagram
    actor Cliente
    participant Page as ManageAppointmentComponent
    participant FSvc as AppointmentService (Angular)
    participant Svc as appointment.service (backend)
    participant DB as MySQL

    Cliente->>Page: abre el enlace con ?token
    Page->>FSvc: getManaged(id, token)
    FSvc->>Svc: GET /appointments/:id/manage con X-Manage-Token
    Svc->>DB: SELECT cita WHERE manage_token_hash = hash(token)
    Svc-->>Page: cita, canModify y canCancel
    Cliente->>Page: elige nueva fecha
    Page->>FSvc: modify(id, token, newDatetime)
    FSvc->>Svc: PATCH /appointments/:id/modify (modifyRules)
    Svc->>DB: BEGIN y SELECT ... FOR UPDATE
    Svc->>DB: SELECT horario ocupado
    Svc->>DB: UPDATE appointments status Pending
    Svc->>DB: INSERT notifications y appointment_logs
    Svc->>DB: COMMIT
    Svc-->>Page: 200 previousDatetime y newDatetime
    Page->>Page: appointment.reload()
```

**Endpoints:**

| Método | Ruta | Quién | Qué hace | Controlador |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/appointments` | Público | Crea la cita y devuelve el token una sola vez | `controllers/appointment.controller.ts:5` (`createAppointment`) |
| GET | `/api/v1/appointments` | Empleado o Gerente | Lista todas las citas (sin paginación) | `appointment.controller.ts:12` (`listAppointments`) |
| PATCH | `/api/v1/appointments/:id/status` | Empleado o Gerente | Confirma, rechaza o cancela | `appointment.controller.ts:15` (`updateStatus`) |
| PATCH | `/api/v1/appointments/:id/reschedule` | Empleado o Gerente | Cambia fecha y hora | `appointment.controller.ts:20` (`reschedule`) |
| GET | `/api/v1/appointments/:id/manage` | Cliente con token (cabecera `X-Manage-Token`) | Ve su cita y su oferta de venta | `appointment.controller.ts:27` (`getManaged`) |
| PATCH | `/api/v1/appointments/:id/modify` | Cliente con token (en el cuerpo) | Mueve su cita | `appointment.controller.ts:30` (`modify`) |
| PATCH | `/api/v1/appointments/:id/cancel` | Cliente con token (en el cuerpo) | Cancela su cita | `appointment.controller.ts:34` (`cancel`) |

**Reglas de negocio:**

| Regla | Dónde |
| --- | --- |
| Horario: lunes a viernes 9–17 h, sábado 9–15 h, domingo cerrado | `utils/schedule.ts:17-23` (`isBusinessHour`), usado por `appointmentDatetime` en `validators/common.ts:61-72` |
| Solo fechas futuras y hasta 30 días, al crear, reprogramar o mover | `validators/common.ts:61-72` (`appointmentDatetime`) |
| Un cliente no puede tener dos citas a la misma hora | `UNIQUE(client_email, appointment_datetime)` en `schema.sql:176`; el servicio traduce el error a 409 (`appointment.service.ts:32-35`) |
| El auto debe existir y estar `Available` (se bloquea con `FOR UPDATE`) | `services/appointment.service.ts:19-23` |
| Una "Sale evaluation" puede no tener auto | `validators/appointment.validators.ts:13-15` |
| Solo se guarda el hash SHA-256 del token | `appointment.service.ts:15`, `utils/manageToken.ts:4-15` |
| Transiciones válidas: `Pending` → `Confirmed`, `Rejected` o `Cancelled`; `Confirmed` → `Cancelled` | `appointment.service.ts:72-80` (`updateAppointmentStatus`) |
| Rechazar o cancelar exige un motivo | `appointment.service.ts:70` |
| Quien confirma queda como empleado responsable (si no había uno) | `appointment.service.ts:75-76` |
| La reprogramación del personal no puede chocar con otra cita del mismo cliente | `appointment.service.ts:88-102` (`rescheduleAppointment`) |
| El cliente solo mueve o cancela citas `Pending` o `Confirmed` | `appointment.service.ts:115-117` (`lockOwnAppointment` con `ACTIVE_APPOINTMENT`) |
| El cliente no puede mover su cita a menos de 2 horas del inicio | `appointment.service.ts:10` (`TWO_HOURS`) y `190-192` |
| La cita movida regresa a `Pending` y se avisa al empleado | `appointment.service.ts:204-207` |
| Cancelar exige `confirm: true`; el motivo es opcional | `validators/appointment.validators.ts:26` (`cancelRules`) |
| Una cita de compra no se puede mover después del fin de la reserva de 72 h (D3) | `appointment.service.ts:176-187` |
| Cancelar (cliente) o rechazar y cancelar (personal) una cita también cancela su operación y libera el auto apartado (D9) | `appointment.service.ts:82` y `218`, `services/trade.service.ts:224-239` (`cancelLinkedTrade`) |

**Archivos involucrados:**

| Capa | Archivos |
| --- | --- |
| Frontend | `pages/car-detail/`, `components/appointment-modal/`, `pages/manage-appointment/`, `pages/employee-appointments/`, `services/appointment.service.ts`, `models/appointment.model.ts`, `utils/datetime.ts`, `utils/http-error.ts` |
| Backend | `routes/appointment.routes.ts`, `validators/appointment.validators.ts`, `validators/common.ts`, `controllers/appointment.controller.ts`, `services/appointment.service.ts`, `models/appointment.model.ts`, `utils/schedule.ts`, `utils/manageToken.ts` |
| Base de datos | `appointments`, `cars`, `staff`, `notifications`, `appointment_logs` y, por D9, `trades` |

**Pruebas:** `tests/appointments.test.ts` (5: crea la cita y devuelve el token, 409 si el auto no está disponible, rechaza un horario fuera de atención, rechaza un correo inválido y la lista solo para el personal). Mover y cancelar con el token no tienen prueba automática desde la limpieza; se revisaron a mano.

**Si te preguntan…**

- **¿Cómo sabe el sistema que la cita es del cliente si no tiene cuenta?** Al crearla se genera un token aleatorio de 64 caracteres hexadecimales. El cliente recibe el token y la base guarda solo su SHA-256. Cada consulta compara `manage_token_hash` con el hash del token que llega; si alguien roba la base, no puede usar los hashes como enlaces.
- **¿Por qué id o token incorrecto dan el mismo 404?** Para que nadie pueda probar ids y saber cuáles existen (`appointment.service.ts:106-114`).
- **¿Qué evita que dos personas aparten el mismo horario?** La transacción con `SELECT ... FOR UPDATE` serializa las peticiones, y el `UNIQUE(client_email, appointment_datetime)` es la última defensa. Desde la limpieza, el backend también revisa el horario de atención cuando el cliente mueve su cita (`modifyRules` usa `appointmentDatetime`); antes solo lo revisaba el navegador.

### 6.4 Flujo 4: solicitud de compra-venta y precio

> **Completo**, con un límite: los correos **no se envían de verdad** (`sendMail` solo los escribe en el log). La función que recalculaba el precio después de la inspección (`recalculateForTrade`) no tenía *endpoint* y se quitó en la limpieza.

**Historias:** US-09 (solicitar comprar un auto), US-10 (ofrecer mi auto en venta) y US-11 (ver el desglose del precio). **Actores:** cliente, Empleado (recibe la solicitud) y Gerente (recibe alertas de precio). **Qué logra el usuario:** el cliente ve el precio final de un auto con su desglose, elige forma de pago y lo aparta 72 horas con una cita. También puede ofrecer su propio auto y recibir una estimación. Desde el enlace de su cita ve su solicitud, su desglose y sus documentos, y puede cancelarla.

#### El motor de precios (US-11)

Todo precio sale de una sola función **pura**, `calculatePrice` (`backend/src/services/pricing.engine.ts:21`): no lee la base ni el reloj, recibe todo como parámetro y calcula en **centavos** para no perder decimales. Las reglas viven en `backend/src/config/pricing.ts:8-38` y son valores de ejemplo que el equipo ajusta con el cliente.

`precio final = base + ajuste por kilometraje + (llantas + daños) + cargos − descuentos`

| Concepto | Regla (`config/pricing.ts`) | Aplica a |
| --- | --- | --- |
| Kilometraje | −0.5 % por cada 1 000 km sobre lo esperado (15 000 km por año de antigüedad), tope −20 %; menos km nunca suma | Compra y venta |
| Llantas | `Fair` −2 %, `Poor` −5 % | Compra y venta |
| Daños | El monto de la inspección (hoy siempre 0) | Compra y venta |
| Cargo administrativo | +$3 500 | Solo compra |
| Financiamiento | +2 % | Solo compra, si paga con `Financing` |
| Descuento de contado | −1 % | Solo compra, si paga con `Cash` |
| Margen de la agencia | −15 % | Solo venta (la agencia compra más barato) |

Si el auto no tiene precio base o el resultado no es positivo, lanza `HttpError(422, PRICE_NOT_AVAILABLE)`, y `pricing.service.ts` avisa a todos los gerentes, como máximo una vez cada 24 horas por auto (`notifyMissingPrice`, `services/pricing.service.ts:21-44`).

#### Pasos (solicitud de compra, US-09)

1. En el detalle del auto, el botón **Request to buy** lleva a `/cars/:id/buy` (`pages/car-detail/car-detail.component.html:51-52`).
2. `BuyCarComponent` pide el desglose con `GET /cars/:id/quote?paymentMethod=` cada vez que cambia la forma de pago, y los horarios libres con `GET /purchase-requests/slots` (`pages/buy-car/buy-car.component.ts:62-70`).
3. Al enviar, `TradeService.createPurchaseRequest` hace `POST /purchase-requests` con auto, forma de pago, contacto y horario, **sin precio** (`buy-car.component.ts:87-97`). Si alguien agrega un campo `price`, el servidor lo ignora: `purchaseRequestRules` no tiene regla para él y `matchedData` no lo entrega (`validators/trade.validators.ts:14`).
4. `requestPurchase` revisa que el correo no tenga ya 3 operaciones activas (`services/purchaseRequest.service.ts:52`).
5. Dentro de **una transacción** (`withTransaction`):
   1. Calcula el precio en el servidor (`quoteCar`).
   2. Revisa que la cita caiga dentro de las próximas 72 horas, con el reloj de MySQL.
   3. **Aparta el auto** con un solo `UPDATE ... WHERE status = 'Available'`; si cambió 0 filas, otro cliente lo apartó (409).
   4. Revisa el horario y asigna al empleado con menos operaciones activas (503 si no hay ninguno).
   5. Crea la cita `Purchase`, la operación con `reserved_until = NOW() + 72 h` y sus 2 documentos requeridos, el desglose y la notificación (`purchaseRequest.service.ts:57-126`).
6. Solo **después** del `COMMIT` manda los correos al cliente y al empleado y escribe el evento en el log (`purchaseRequest.service.ts:134-163`).
7. La pantalla muestra la confirmación y el enlace para administrar la solicitud.

```mermaid
sequenceDiagram
    actor Cliente
    participant Buy as BuyCarComponent
    participant TS as TradeService (Angular)
    participant Ctl as trade.controller createPurchaseRequest
    participant Svc as requestPurchase (purchaseRequest.service)
    participant Price as quoteCar y calculatePrice
    participant Trade as trade.service
    participant DB as MySQL
    participant Mail as sendMail

    Cliente->>Buy: forma de pago, horario y contacto
    Buy->>TS: createPurchaseRequest(solicitud sin precio)
    TS->>Ctl: POST /api/v1/purchase-requests (purchaseRequestRules)
    Ctl->>Svc: requestPurchase(matchedData)
    Svc->>Trade: countActiveTrades(email)
    Svc->>DB: BEGIN
    Svc->>Price: quoteCar(carId, paymentMethod, conn)
    Svc->>DB: ¿cita dentro de 72 h?
    Svc->>DB: UPDATE cars SET Reserved WHERE status Available
    DB-->>Svc: 1 fila o 0 (409)
    Svc->>DB: SELECT horario ocupado
    Svc->>Trade: pickEmployee
    Svc->>DB: INSERT appointments
    Svc->>Trade: insertTrade (con documentos)
    Svc->>DB: saveBreakdown y notificación
    Svc->>DB: COMMIT
    Svc->>Mail: correos al cliente y al empleado
    Svc-->>Buy: 201 con desglose, documentos y manageToken
```

#### Pasos (oferta de venta, US-10)

1. **Paso 1:** `SellMyCarComponent.bookEvaluation` agenda una cita `Sale evaluation` sin auto (`pages/sell-my-car/sell-my-car.component.ts:131`).
2. **Paso 2:** `getEstimate` llama a `POST /sale-offers/estimate` (`sell-my-car.component.ts:166-174`). `estimateOffer` toma como precio base el **promedio** de `base_price` de los autos con la misma marca, modelo y año (`services/pricing.service.ts:79-88`) y aplica el motor con el margen de 15 %. Si no hay autos parecidos o el resultado es menor a $20 000, responde 422 (`saleOffer.service.ts:37-43`).
3. **Paso 3:** el cliente elige de 3 a 10 fotos y acepta; `submitOffer` envía todo (`sell-my-car.component.ts:198-204`).
4. `createSaleOffer` revisa las fotos (bytes reales; más de 5 MB → 413) y **vuelve a calcular** la estimación (`services/saleOffer.service.ts:45-60`). La aceptación (`acceptEstimate: true`) ya la exigió `saleOfferRules`.
5. En una transacción: valida la cita con el hash del token, el límite de 3 operaciones, elige empleado, guarda las fotos con nombres aleatorios, crea el auto (`Pending evaluation`, fuera del catálogo), la operación `Sale` con sus 5 documentos, el desglose, la notificación y la bitácora (`saleOffer.service.ts:64-119`).
6. Si algo falla, borra las fotos guardadas (`saleOffer.service.ts:145-151`). Después del `COMMIT`, correos y log.
7. **Precio pedido:** desde la página de la cita, `PATCH /sale-offers/:id/listing-price` permite pedir hasta 10 % más, una vez cada 24 horas (`updateListingPrice`, `saleOffer.service.ts:155-186`).

#### Pasos (ver y cancelar la solicitud)

1. `ManageAppointmentComponent` carga la cita y, si es de compra o tiene oferta, pide `GET /appointments/:id/request` con la cabecera `X-Manage-Token` (`pages/manage-appointment/manage-appointment.component.ts:55-68`, `services/appointment.service.ts:79-84`).
2. **Cancel request** pide una confirmación en pantalla y luego llama a `PATCH /appointments/:id/request/cancel` (`manage-appointment.component.ts:124-131`).
3. `cancelCustomerRequest` usa `cancelLinkedTrade`: en la misma transacción cancela la operación, regresa el auto a `Available` si estaba apartado y cancela la cita (`services/trade.service.ts:279-309`).

**Endpoints:**

| Método | Ruta | Quién | Qué hace | Controlador |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/cars/:id/quote?paymentMethod=` | Público | Desglose del precio de un auto disponible; no guarda nada | `controllers/trade.controller.ts:15` (`quote`) |
| GET | `/api/v1/purchase-requests/slots?carId=` | Público | Horarios libres dentro de las próximas 72 h | `trade.controller.ts:20` (`slots`) |
| POST | `/api/v1/purchase-requests` | Público (límite por IP) | Aparta el auto 72 h y crea cita, operación, desglose y documentos | `trade.controller.ts:24` (`createPurchaseRequest`) |
| POST | `/api/v1/sale-offers/estimate` | Público | Estimación con desglose; no guarda nada | `trade.controller.ts:27` (`estimate`) |
| POST | `/api/v1/sale-offers` | Cliente con token (límite por IP) | Crea auto y operación de venta | `trade.controller.ts:30` (`createOffer`) |
| PATCH | `/api/v1/sale-offers/:id/listing-price` | Cliente con token | Cambia el precio pedido | `trade.controller.ts:34` (`listingPrice`) |
| GET | `/api/v1/appointments/:id/request` | Cliente con token (cabecera) | Ve su solicitud, desglose y documentos | `trade.controller.ts:39` (`getRequest`) |
| PATCH | `/api/v1/appointments/:id/request/cancel` | Cliente con token (cuerpo) | Cancela la solicitud y su cita | `trade.controller.ts:42` (`cancelRequest`) |
| GET | `/api/v1/trades/:id` | Empleado o Gerente | Revisión completa; se amplió en el Flujo 6 (ver 6.6) | `trade.controller.ts:53` (`review`) |

**Reglas de negocio:**

| Regla | Dónde |
| --- | --- |
| El precio siempre lo calcula el servidor; un campo `price` en la petición se ignora | `validators/trade.validators.ts:14` y `18-28` (no hay regla para `price`), `services/saleOffer.service.ts:58-60` |
| Cálculo en centavos y redondeo al final | `services/pricing.engine.ts:8-13` |
| Sin precio base → 422 y alerta a los gerentes (máximo 1 cada 24 h) | `pricing.engine.ts:22-24`, `services/pricing.service.ts:14-54` |
| Un auto se aparta con un `UPDATE` condicional: solo gana una petición | `purchaseRequest.service.ts:68-74` |
| La reserva dura 72 horas y la cita debe caer dentro de ese plazo | `purchaseRequest.service.ts:22` y `61-67`, `services/trade.service.ts:201-203` (`insertTrade`) |
| Máximo 3 operaciones activas por correo | `trade.service.ts:13` (`MAX_ACTIVE_TRADES_PER_CLIENT`), `purchaseRequest.service.ts:52`, `saleOffer.service.ts:78` |
| Se asigna el Empleado con menos operaciones activas (503 si no hay) | `trade.service.ts:142-154` (`pickEmployee`) |
| Documentos requeridos: 2 en compra, 5 en venta | `models/trade.model.ts:18-21` (`REQUIRED_DOCUMENTS`) |
| Venta: de 3 a 10 fotos JPG o PNG reales, de hasta 5 MB (más grande → 413) | `saleOffer.service.ts:24-25` y `45-53`, `utils/photo.util.ts:18-33` |
| Venta: mínimo $20 000 para comprar en línea | `models/trade.model.ts:10` (`MIN_SALE_PRICE`), `saleOffer.service.ts:39-41` |
| Precio pedido: hasta 10 % sobre la estimación, una vez cada 24 h | `saleOffer.service.ts:26-27` y `155-186` (`updateListingPrice`) |
| Cancelar o rechazar la cita cancela también la operación ligada y libera el auto (D9) | `trade.service.ts:224-239` (`cancelLinkedTrade`), usado en `appointment.service.ts:82` y `218` |
| Una cita de compra no se puede mover después de que termine la reserva (D3) | `services/appointment.service.ts:176-187` |
| Los correos se mandan **después** del `COMMIT` | `utils/logger.ts:32-38` (`sendMail`) y los servicios que la llaman al final |
| El log solo guarda ids y montos, nunca nombres, correos completos ni tokens | `utils/logger.ts:18-30` |
| A las 72 h, la tarea programada cancela la operación, libera el auto y cancela la cita (no toca citas ya atendidas) | `trade.service.ts:313-371` (`releaseExpiredReservations`), `jobs/reservationExpiry.job.ts:10-26` |

**Archivos involucrados:**

| Capa | Archivos |
| --- | --- |
| Frontend | `pages/buy-car/`, `pages/sell-my-car/`, `pages/manage-appointment/`, `components/price-breakdown/`, `services/car.service.ts` (cotización), `services/trade.service.ts` (horarios, compra, estimación, oferta y precio pedido), `services/appointment.service.ts` (ver y cancelar la solicitud), `models/price-breakdown.model.ts`, `models/purchase-request.model.ts`, `models/sale-offer.model.ts`, `models/trade-request.model.ts` |
| Backend | `config/pricing.ts`, `services/pricing.engine.ts`, `services/pricing.service.ts`, `services/purchaseRequest.service.ts`, `services/saleOffer.service.ts`, `services/trade.service.ts`, `models/trade.model.ts`, `controllers/trade.controller.ts`, `routes/trade.routes.ts`, `validators/trade.validators.ts`, `middlewares/rateLimit.ts`, `utils/` (`manageToken`, `schedule`, `transaction`, `logger`, `photo.util`), `jobs/reservationExpiry.job.ts` |
| Base de datos | `trades` (con `payment_method`), `cars`, `appointments`, `price_breakdowns`, `documents`, `notifications`, `trade_logs`, `appointment_logs`; migración `sql/migrations/004_flow4_payment_method.sql` |

**Pruebas:** `tests/pricing.engine.test.ts` (5): cargo administrativo en la compra, descuento de contado y cargo de financiamiento, kilometraje y llantas, margen de la venta y 422 sin precio base. La compra, la oferta de venta y la tarea de 72 h no tienen pruebas automáticas desde la limpieza; se revisaron a mano contra MySQL.

**Si te preguntan…**

- **¿Cómo se evita que dos personas aparten el mismo auto?** Con dos barreras:
  1. `requestPurchase` ejecuta `UPDATE cars SET status = 'Reserved' WHERE car_id = ? AND status = 'Available'`. MySQL bloquea la fila, así que solo la primera petición cambia 1 fila; la segunda cambia 0 y recibe 409.
  2. La columna generada `active_car_id` con `UNIQUE` impide dos operaciones activas del mismo auto; si la segunda llegara a insertar, el servicio traduce el error a 409 (`purchaseRequest.service.ts:127-132`).
- **¿Qué pasa a las 72 horas?** La tarea `startReservationExpiryJob` corre al arrancar y cada 5 minutos. Cada operación vencida se libera en su propia transacción: la operación queda `Cancelled`, el auto vuelve a `Available` y la cita se cancela con el motivo "Reservation expired (72 h)". No toca operaciones cuya cita ya está `Completed`. Correrla dos veces no cambia nada la segunda vez.
- **¿Por qué el motor de precios es una función pura?** Porque así se prueba sin base de datos ni reloj (`tests/pricing.engine.test.ts`), y el mismo cálculo sirve para cotizar y para estimar.
- **¿Por qué los correos se mandan después del `COMMIT`?** Si el servidor de correo falla o tarda, la solicitud del cliente no se deshace ni se retrasa. Además, un correo no se puede "deshacer" con un `ROLLBACK`.

### 6.5 Flujo 5: atención en la agencia

> **Incompleto.** Se pueden **agendar** pruebas de manejo (US-14) y hacer lo mínimo que pide el Flujo 6: marcar la cita como atendida, registrar una inspección (US-15) y marcar los documentos como recibidos o rechazados (US-16). Falta registrar la hora real y las observaciones de la prueba de manejo, subir fotos de la inspección o archivos de los documentos y recalcular el precio después de inspeccionar. Todas las rutas exigen sesión de Empleado o Gerente.

**Historias:** US-14 (pruebas de manejo), US-15 (inspeccionar autos), US-16 (verificar documentos). **Actores:** Empleado (y Gerente, que la pantalla también deja entrar). **Qué logra el usuario:** el empleado ve las citas de tipo "Test drive" que aún no tienen prueba, elige una y la agenda; el sistema impide que el mismo auto tenga dos pruebas que se traslapen. Además, desde cada operación registra la inspección y revisa los documentos.

**Pasos (prueba de manejo):**

1. `EmployeeTestDrivesComponent` carga las citas pendientes y las pruebas próximas (`employee-test-drives.component.ts:32-33`).
2. Al elegir una cita, propone su hora y 45 minutos de duración (`DEFAULT_DURATION_MIN`, línea 14, y `selectAppointment`, línea 49).
3. `submit` envía `appointmentId`, `carId` y el horario a `POST /test-drives` (`services/test-drive.service.ts:30-31`). El backend toma al empleado que acompaña del token, no del cuerpo (`controllers/testDrive.controller.ts:7-10`).
4. `scheduleTestDriveRules` normaliza las fechas a `YYYY-MM-DD HH:MM:SS` y exige fin mayor que inicio (`validators/testDrive.validators.ts:4-12`).
5. `scheduleTestDrive` abre una transacción, bloquea la fila del auto con `FOR UPDATE`, revisa auto, empleado, cita, tipo de cita y prueba previa, busca traslapes e inserta; cada falla lanza 404 o 409 (`services/testDrive.service.ts:8-48`).

```mermaid
sequenceDiagram
    actor Empleado
    participant Page as EmployeeTestDrivesComponent
    participant TSvc as TestDriveService (Angular)
    participant Val as scheduleTestDriveRules + validate
    participant Ctl as testDrive.controller schedule
    participant Svc as scheduleTestDrive (backend)
    participant DB as MySQL

    Empleado->>Page: elige cita y horario
    Page->>TSvc: schedule(datos)
    TSvc->>Val: POST /api/v1/test-drives con Bearer (staffOnly)
    Val-->>Ctl: datos limpios o 400
    Ctl->>Svc: scheduleTestDrive(datos + employeeId del token)
    Svc->>DB: BEGIN y SELECT car FOR UPDATE
    Svc->>DB: revisa staff, cita y prueba previa
    Svc->>DB: SELECT traslape del mismo auto
    Svc->>DB: INSERT test_drives y COMMIT
    Svc-->>Ctl: prueba creada o HttpError 404 / 409
    Ctl-->>Page: 201 o error
    Page->>Page: recarga pendientes y próximas
```

**Pasos (mínimo para el Flujo 6), en `/employee/trades/:id/register`:**

1. **Mark as attended** llama a `PATCH /trades/:id/appointment/complete`: la cita pasa de `Pending` o `Confirmed` a `Completed`. No es requisito para registrar, pero evita que la tarea de 72 h cancele la compra.
2. En cada documento, **Received** o **Reject** llama a `PATCH /trades/:id/documents`. Si la operación no pide ese documento, responde 404.
3. **Record inspection** guarda en `inspections` las tres condiciones (`Good`, `Fair`, `Poor`) y el resultado (`Fit for sale`, `Needs repair`, `Spare parts only`).

Los tres pasos bloquean la operación con `FOR UPDATE` y solo funcionan si está `In progress`; si no, responden 409 (`lockInProgress` en `services/tradeClosing.service.ts:96-104`, y `recordInspection`, `setDocumentStatus` y `completeAppointment` en `368-409`).

**Endpoints:**

| Método | Ruta | Quién | Qué hace | Controlador |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/test-drives` | Empleado o Gerente | Pruebas que aún no terminan | `controllers/testDrive.controller.ts:11` (`listUpcoming`) |
| GET | `/api/v1/test-drives/pending-appointments` | Empleado o Gerente | Citas "Test drive" desde hoy sin prueba | `testDrive.controller.ts:14` (`listPendingAppointments`) |
| POST | `/api/v1/test-drives` | Empleado o Gerente | Agenda una prueba sin traslapes; el acompañante es el usuario del token | `testDrive.controller.ts:7` (`schedule`) |
| PATCH | `/api/v1/trades/:id/appointment/complete` | Empleado o Gerente | Marca la cita como atendida | `controllers/trade.controller.ts:95` (`completeAppointment`) |
| PATCH | `/api/v1/trades/:id/documents` | Empleado o Gerente | Marca un documento como `Pending`, `Received` o `Rejected` | `trade.controller.ts:91` (`documents`) |
| POST | `/api/v1/trades/:id/inspection` | Empleado o Gerente | Registra una inspección del auto (201) | `trade.controller.ts:87` (`inspection`) |

**Reglas de negocio:**

| Regla | Dónde |
| --- | --- |
| Dos horarios se traslapan si cada uno empieza antes de que termine el otro; tocarse está permitido | `services/testDrive.service.ts:29-40` |
| Las solicitudes para el mismo auto se procesan una a la vez (bloqueo de la fila del auto) | `testDrive.service.ts:10-13` |
| La cita debe ser de tipo `Test drive` y no tener ya una prueba | `testDrive.service.ts:18-27` y `UNIQUE(appointment_id)` en `schema.sql:214` |
| Cualquier miembro del personal puede acompañar | `testDrive.service.ts:15-16` |
| El fin debe ser posterior al inicio | `validators/testDrive.validators.ts:9-10` y `CHECK` en `schema.sql:215` |
| Las fechas se manejan como texto local `YYYY-MM-DD HH:MM:SS`, sin zona horaria | `validators/common.ts:53-58` (`datetime`) |

**Archivos involucrados:**

| Capa | Archivos |
| --- | --- |
| Frontend | `pages/employee-test-drives/`, `services/test-drive.service.ts`, `models/test-drive.model.ts` |
| Backend | `routes/testDrive.routes.ts`, `validators/testDrive.validators.ts`, `controllers/testDrive.controller.ts`, `services/testDrive.service.ts`, `models/testDrive.model.ts` |
| Mínimo para el Flujo 6 | `pages/trade-register/` y los archivos de cierre del backend (ver 6.6) |
| Base de datos | `test_drives`, `appointments`, `cars`, `staff`, `inspections`, `documents` |

**Pruebas:** no tiene pruebas automáticas desde la limpieza; las pruebas de manejo y el mínimo del Flujo 6 se revisaron a mano contra MySQL.

**Si te preguntan…**

- **¿Cómo se evita que dos empleados agenden el mismo auto a la misma hora?** El `SELECT ... FOR UPDATE` sobre la fila del auto hace que la segunda transacción espere a que termine la primera. Cuando por fin revisa traslapes, ya ve la prueba recién insertada y responde 409.
- **¿Por qué no se usa `Date` de JavaScript para las fechas?** Porque MySQL `DATETIME` guarda la hora local de la agencia sin zona horaria; convertirla a `Date` podría moverla horas. Se compara como texto con formato fijo.
- **Huecos que conviene reconocer:** no se revisa `test_drive_authorized` del auto ni se cambia su estado a `In test drive`. La inspección no recalcula el precio y no guarda quién la hizo en la tabla (solo en el log).

### 6.6 Flujo 6: cierre de la operación

> **Completo para autos.** Se puede registrar una operación, generar su contrato en PDF, aprobarla, rechazarla, devolverla y cancelarla. Dos límites: los correos solo se escriben en el log (`sendMail`) y las operaciones de refacciones se cerrarán en el Flujo 7 (aquí no se pueden registrar ni aprobar).

**Historias:** US-17 (registrar la operación), US-18 (generar el contrato) y US-19 (aprobar, rechazar o devolver). **Actores:** Empleado y Gerente; el cliente solo recibe correos. **Qué logra el usuario:** el empleado ve qué falta para cerrar una operación, captura el precio final y el pago, y obtiene el contrato con su número. El gerente revisa todo en una pantalla y decide. Al aprobar, el auto cambia de estado, queda el movimiento de inventario y se crea el recibo.

En la base, los tipos se nombran desde el lado del cliente: **`Purchase` = el cliente compra** un auto de la agencia y **`Sale` = el cliente vende** su auto a la agencia. En cambio, el motivo del movimiento de inventario se nombra desde el lado de la agencia. Por eso aprobar una `Purchase` registra una salida con motivo `Sale`.

#### Estados de la operación y del auto

```mermaid
stateDiagram-v2
    [*] --> InProgress: solicitud del cliente (Flujo 4)
    state "In progress" as InProgress
    state "Pending approval" as Pending
    InProgress --> Pending: registrar (Empleado o Gerente)
    InProgress --> Cancelled: cancelar, o vence a las 72 h
    Pending --> InProgress: devolver con comentarios (Gerente)
    Pending --> Completed: aprobar (Gerente)
    Pending --> Rejected: rechazar (Gerente)
    Completed --> [*]
    Rejected --> [*]
    Cancelled --> [*]
```

La tabla de la máquina de estados también acepta `In progress → Rejected`, pensado para el Flujo 5 (documento falso o auto robado), pero **ninguna ruta lo hace hoy**: `rejectTrade` solo cambia operaciones `Pending approval` y en otro caso responde 409. Las cancelaciones del cliente y de la tarea de 72 h son anteriores y no usan la máquina de estados; revisan por su cuenta que la operación siga `In progress`.

| Decisión | `Purchase` (el cliente compra) | `Sale` (el cliente vende) |
| --- | --- | --- |
| Aprobar | Auto `Reserved` → `Sold` y `Out of stock`; movimiento `Out` / `Sale` | Auto `Pending evaluation` → `Available` (exige `salePrice`) o `Spare parts` si la última inspección dice `Spare parts only`; queda `In stock`, con su `purchase_price`; movimiento `In` / `Purchase` |
| Rechazar o cancelar | Auto `Reserved` → `Available` (vuelve al catálogo) | El auto sigue `Pending evaluation` y queda `Out of stock` |
| Devolver | El auto no cambia | El auto no cambia |

#### Pasos (registrar y generar el contrato, US-17 y US-18)

1. `/employee/trades` muestra las operaciones `In progress` asignadas a quien inició sesión; los dos filtros se pueden cambiar (`pages/employee-trades/employee-trades.component.ts:22-26`).
2. `/employee/trades/:id/register` pide `GET /trades/:id`, que trae en una sola respuesta cliente, auto, desglose, requisitos, inspección, contrato y recibo (`getTradeReview`, `services/tradeClosing.service.ts:164-193`).
3. El empleado completa lo que falta (ver 6.5). La lista marca ✓ o ✗ y **Register** se activa cuando no falta nada y el precio y la referencia de pago son válidos (`pages/trade-register/trade-register.component.ts:60`).
4. El formulario empieza con el precio calculado. Si el empleado lo cambia, la pantalla avisa que el gerente lo revisará.
5. `POST /trades/:id/register` lleva `price`, `paymentMethod` y `paymentReference`. `registerRules` valida el precio (mayor que 0), la forma de pago y la referencia (`validators/trade.validators.ts:44`); los campos de más se ignoran.
6. `registerTrade` hace todo esto en **una transacción** (`services/tradeClosing.service.ts:195-246`):
   1. Bloquea la operación con `FOR UPDATE` (`lockTrade`) y revisa el cambio de estado (`assertTransition`).
   2. Revisa los requisitos. Si falta algo, responde 409 con la lista completa en `missing`.
   3. Marca `price_override` si el precio no es el calculado (compara en centavos).
   4. Cambia la operación a `Pending approval` y borra los comentarios anteriores del gerente.
   5. Genera el contrato (`generateContract`): valida los datos, toma el número, escribe el PDF y guarda la fila en `contracts`.
7. Si algo falla, MySQL deshace los cambios y se descarta el PDF nuevo. Si lo que falla es pdfkit, o tarda más de 5 segundos, responde 503.
8. Después del `COMMIT` avisa por correo a todos los gerentes (con la referencia de pago enmascarada) y escribe `trade.registered` en el log.
9. **View / download contract** baja el PDF (el interceptor agrega el token) y lo abre con `URL.createObjectURL`. **Regenerate** lo vuelve a crear con el **mismo número**.

```mermaid
sequenceDiagram
    actor Empleado
    participant Page as TradeRegisterComponent
    participant Ctl as trade.controller register
    participant Svc as registerTrade (tradeClosing.service)
    participant Con as contract.service
    participant PDF as pdfkit y storage/contracts
    participant DB as MySQL
    participant Mail as sendMail

    Empleado->>Page: precio, forma de pago y referencia
    Page->>Ctl: POST /api/v1/trades/:id/register con Bearer (registerRules)
    Ctl->>Svc: registerTrade(id, staffId, datos)
    Svc->>DB: BEGIN
    Svc->>DB: lockTrade FOR UPDATE
    Svc->>Svc: assertTransition a Pending approval
    Svc->>DB: requirements
    Note over Svc: si falta algo, ROLLBACK y 409 con missing
    Svc->>DB: UPDATE trades ... WHERE status = In progress
    Svc->>Con: generateContract(conn, id, staffId)
    Con->>DB: datos del contrato y findContract
    Con->>DB: nextNumber, solo si aún no hay contrato
    Con->>PDF: archivo temporal (máximo 5 s) y rename
    Con->>DB: INSERT INTO contracts
    Svc->>DB: COMMIT
    Note over Svc,PDF: si algo falla antes, ROLLBACK y discard()
    Svc->>Con: keep()
    Svc->>Mail: correo a los gerentes
    Svc-->>Page: 200 con trade, contractNumber y contractUrl
```

#### Pasos (decisión del gerente, US-19)

1. `/manager/approvals` lista las operaciones `Pending approval` y marca las de precio negociado.
2. `/manager/approvals/:id` muestra la revisión completa. Pide el **precio público de venta** solo si es una `Sale` y la última inspección no dice `Spare parts only` (`pages/manager-approval-detail/manager-approval-detail.component.ts:42`).
3. **Approve** llama a `POST /trades/:id/approve`. En **una transacción** (`approveTrade`, `services/tradeClosing.service.ts:248-302`):
   1. Bloquea la operación y revisa el cambio de estado.
   2. Comprueba que tenga precio, forma de pago, referencia y contrato (si no, 409 con `missing`).
   3. Bloquea el auto, decide su nuevo estado y revisa ese cambio con la máquina de estados.
   4. Guarda la operación `Completed` (inactiva, con `manager_id` y `decided_at`), el auto y el movimiento de inventario.
   5. Toma el número `RC-AAAA-NNNN` y crea el recibo.
4. Después del `COMMIT` avisa por correo al empleado y al cliente.
5. **Reject** y **Return to employee** abren `ReasonDialogComponent`, que exige de 10 a 500 caracteres (`components/reason-dialog/reason-dialog.component.ts:3-4`). La API solo exige que el motivo no esté vacío (`requiredText`). Al rechazar se avisa al empleado y al cliente; al devolver, solo al empleado.
6. El personal también puede cancelar una operación `In progress` con un motivo. La cita **no cambia** y el cliente recibe un correo.

**Endpoints:**

| Método | Ruta | Quién | Qué hace | Controlador |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/trades?status=&assignedToMe=` | Empleado o Gerente | Lista de operaciones (máximo 200) | `controllers/trade.controller.ts:49` (`list`) |
| GET | `/api/v1/trades/:id` | Empleado o Gerente | Revisión completa con requisitos, contrato y recibo | `trade.controller.ts:53` (`review`) |
| POST | `/api/v1/trades/:id/register` | Empleado o Gerente | Registra precio y pago, y genera el contrato | `trade.controller.ts:56` (`register`) |
| GET | `/api/v1/trades/:id/contract` | Empleado o Gerente | Descarga el PDF | `trade.controller.ts:61` (`downloadContract`) |
| POST | `/api/v1/trades/:id/contract` | Empleado o Gerente | Regenera el PDF con el mismo número | `trade.controller.ts:68` (`regenerate`) |
| POST | `/api/v1/trades/:id/cancel` | Empleado o Gerente | Cancela una operación `In progress` con motivo | `trade.controller.ts:71` (`cancel`) |
| POST | `/api/v1/trades/:id/approve` | Gerente | Aprueba: auto, movimiento y recibo | `trade.controller.ts:75` (`approve`) |
| POST | `/api/v1/trades/:id/reject` | Gerente | Rechaza con motivo | `trade.controller.ts:79` (`reject`) |
| POST | `/api/v1/trades/:id/return` | Gerente | Devuelve al empleado con comentarios | `trade.controller.ts:83` (`returnToEmployee`) |

Los tres *endpoints* del mínimo del Flujo 5 están en 6.5.

| Código | Cuándo aparece |
| --- | --- |
| 400 | Datos inválidos, o falta `salePrice` para poner en venta el auto del cliente |
| 401 / 403 | Sin sesión válida / sin el rol necesario |
| 404 | La operación, el contrato o su archivo no existen |
| 409 | Cambio de estado no permitido, requisitos faltantes (`missing`) u otro usuario cambió la operación o el auto |
| 422 | Faltan datos obligatorios del contrato (`missing`) |
| 503 | pdfkit falló o tardó más de 5 segundos |

**Reglas de negocio:**

| Regla | Dónde |
| --- | --- |
| Estados: las acciones del Flujo 6 consultan una sola tabla (D1) | `services/tradeStateMachine.ts:7-25` |
| Para registrar: inspección hecha desde que empezó la operación, todos sus documentos `Received`, desglose y VIN (D2) | `services/tradeClosing.service.ts:50-65` (`requirements`) |
| Un precio distinto del calculado se permite, pero se marca `price_override` (D3) | `tradeClosing.service.ts:207-213` |
| Números consecutivos por año, tomados dentro de la transacción (D4) | `services/contract.service.ts:33-47` (`nextNumber`) |
| Un contrato por operación; regenerarlo conserva el número (D5). Solo se regenera en `In progress` o `Pending approval` | `contract.service.ts:183-234` (`generateContract`) y `236-255` (`regenerateContract`) |
| Si falla el PDF, no se registra nada (D6) | `contract.service.ts:158-164` (`withTimeout`) y `200`, `tradeClosing.service.ts:214-223` |
| Aprobar cambia operación, auto, movimiento y recibo, todo o nada (D7) | `tradeClosing.service.ts:248-302` (`approveTrade`) |
| Rechazar o cancelar una compra libera el auto; en una venta, el auto queda `Out of stock` (D8 y D10) | `tradeClosing.service.ts:106-117` (`restoreCar`) |
| Devolver conserva el contrato y guarda los comentarios, que se borran al registrar de nuevo (D9) | `tradeClosing.service.ts:328-345` (`returnTrade`) y `212` |
| Motivos y comentarios obligatorios (de 10 a 500 caracteres en la pantalla) | `validators/trade.validators.ts:37` y `46-48`, `components/reason-dialog/reason-dialog.component.ts:3-4` |
| Bloqueo de la operación y `UPDATE ... WHERE status = ?`; 0 filas responde 409 (D11) | `services/trade.service.ts:171-191` (`lockTrade`), `tradeClosing.service.ts:33-42` (`updateStatus`) |
| Solo el Gerente decide; además, la llave `fk_trades_manager` exige que el aprobador tenga ese rol | `routes/trade.routes.ts:31-33`, `schema.sql:314-315` |
| La bitácora de estas acciones son líneas de `logEvent`, sin tabla nueva (D12) | `utils/logger.ts:22-24` |

**Archivos involucrados:**

| Capa | Archivos |
| --- | --- |
| Frontend | `pages/employee-trades/`, `pages/trade-register/`, `pages/manager-approvals/`, `pages/manager-approval-detail/`, `components/requirements-checklist/`, `components/reason-dialog/`, `components/price-breakdown/`, `services/trade.service.ts`, `models/trade.model.ts` |
| Backend | `services/tradeStateMachine.ts`, `config/agency.ts`, `routes/trade.routes.ts`, `validators/trade.validators.ts`, `controllers/trade.controller.ts`, `services/tradeClosing.service.ts`, `services/contract.service.ts`, `services/trade.service.ts` (`findTradeDetails`, `lockTrade`), `models/trade.model.ts`, `errors/HttpError.ts` |
| Base de datos | `trades` (7 columnas nuevas), `document_counters` (nueva), `contracts`, `receipts`, `stock_movements`, `cars`, `documents`, `inspections`, `price_breakdowns`, `appointments`, `staff`; migración `sql/migrations/006_flow6_closing.sql` |
| Archivos | `backend/storage/contracts/` (privada e ignorada por Git); ejemplo en `Documentation/ejemplo-contrato-CT-2026-0003.pdf` |

**Pruebas:** `tests/tradeStateMachine.test.ts` (2): acepta los cambios del Flujo 6 y responde 409 a cualquier otro. El registro, el contrato y la aprobación no tienen pruebas automáticas desde la limpieza; se revisaron a mano contra MySQL.

**Cómo mostrarlo:** sigue la sección "Probar el flujo 6" del `README.md`.

**Si te preguntan…**

- **¿Qué pasa si dos gerentes aprueban al mismo tiempo?** El primero bloquea la operación con `FOR UPDATE` y el segundo espera. Cuando le toca, ya está `Completed` y la máquina de estados responde 409. El `UPDATE` condicional y `UNIQUE(trade_id)` en `receipts` son defensas extra: quedan un solo recibo y un solo movimiento.
- **¿Cómo evitan repetir números de contrato?** El contador se incrementa con un `UPDATE` que bloquea su fila hasta el final de la transacción: otra transacción espera y recibe el siguiente. Si hay `ROLLBACK`, el número se recupera. Además, `contract_number` y `receipt_number` son llaves primarias. No se usa `MAX() + 1`, porque dos transacciones podrían leer el mismo máximo.
- **MySQL no puede deshacer un archivo; ¿qué hacen si falla algo después de crear el PDF?** El PDF se escribe con nombre temporal y se renombra. Si existía uno, se guarda como respaldo. Si la transacción falla, `discard()` borra el nuevo y restaura el anterior; después del `COMMIT`, `keep()` borra el respaldo (`contract.service.ts:204-228`). Si el servidor se apaga justo a la mitad, podría quedar un archivo suelto o con su nombre de respaldo.
- **¿Por qué no se bloquea la fila del contrato con `FOR UPDATE`?** Cuando la fila no existe, InnoDB bloquea el **hueco** donde iría. Dos registros simultáneos bloqueaban huecos y se impedían insertar (*deadlock*). Basta con bloquear la operación, porque cada contrato pertenece a una sola (`contract.service.ts:185`).
- **¿Se puede vender a un precio distinto del calculado?** Sí, pero queda marcado como negociado: el gerente lo ve en pantalla y en el correo, y el log guarda ambos precios. Nada se completa sin su aprobación.
- **¿Puede alguien ver un contrato con solo conocer la URL?** No. La ruta exige sesión y rol, y la ubicación del archivo sale de la base, nunca de la petición. Además, se comprueba que esté dentro de `storage` (`contractFile`, `contract.service.ts:257-266`). La respuesta lleva `Cache-Control: private, no-store` (`trade.controller.ts:65`).
- **Huecos que conviene reconocer:**
  - Un Gerente puede registrar **y** aprobar la misma operación, y cualquier empleado puede registrar una asignada a otro.
  - Si el gerente devuelve una compra y la cita no está `Completed`, la tarea de 72 h puede cancelarla cuando venza la reserva. Por eso conviene marcar antes la cita como atendida.
  - La inspección no recalcula el precio.
  - El motivo o los comentarios quedan escritos en el log.
  - El contrato no tiene firma electrónica: se imprime y se firma a mano. El recibo es un registro en la base, no un PDF ni una factura.

### 6.7 Flujo 7: refacciones, recibos e ingresos

> **Incompleto.** Existe el catálogo público de refacciones, su detalle, el alta (solo Gerente) y el registro de entradas y salidas (funciona solo para el Gerente, ver 6.2). **Falta** que el cliente compre refacciones (US-12) y el reporte de recibos e ingresos (US-23); los recibos solo se pueden leer como tabla en `/manager/data/receipts`, sin totales ni filtros por fecha.

**Historias:** US-12 (comprar refacciones), US-23 (consultar recibos e ingresos). **Actores:** cliente, Empleado y Gerente. **Qué logra el usuario:** el cliente busca refacciones por marca o modelo compatible; el gerente registra nuevas refacciones, opcionalmente ligadas al auto del que salieron.

**Pasos (alta de refacción):**

1. `SparePartsComponent` valida marca, modelo y precio (`pages/spare-parts/spare-parts.component.ts:34-48`).
2. `SparePartService.createSparePart` envía `POST /spare-parts`; el interceptor agrega el token (`services/spare-part.service.ts:46-50`).
3. `managerOnly` revisa el JWT y el rol (`routes/sparePart.routes.ts:10`).
4. `createSparePartRules` valida marca, modelo, precio y `carId` opcional (`validators/sparePart.validators.ts:8-14`); `createSparePart` revisa que el `carId` exista e inserta (`services/sparePart.service.ts:38-48`).

```mermaid
sequenceDiagram
    actor Gerente
    participant Page as SparePartsComponent
    participant SPS as SparePartService (Angular)
    participant MW as managerOnly
    participant Val as createSparePartRules + validate
    participant Ctl as sparePart.controller create
    participant Svc as createSparePart (backend)
    participant DB as MySQL

    Gerente->>Page: marca, modelo, precio y auto opcional
    Page->>SPS: createSparePart(datos)
    SPS->>MW: POST /api/v1/spare-parts con Bearer
    MW->>Val: next()
    Val-->>Ctl: datos limpios o 400
    Ctl->>Svc: createSparePart(matchedData)
    Svc->>DB: SELECT car_id si viene carId
    Svc->>DB: INSERT INTO spare_parts
    Svc-->>Ctl: refacción creada o HttpError 404
    Ctl-->>Page: 201 Spare part registered successfully
```

**Endpoints:**

| Método | Ruta | Quién | Qué hace | Controlador |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/spare-parts?page=&search=` | Público | Catálogo paginado (20) con búsqueda | `controllers/sparePart.controller.ts:5` (`list`) |
| GET | `/api/v1/spare-parts/:id` | Público | Detalle de una refacción | `sparePart.controller.ts:9` (`getById`) |
| POST | `/api/v1/spare-parts` | Gerente | Alta de refacción | `sparePart.controller.ts:12` (`create`) |
| POST | `/api/v1/spare-parts/:id/stock-movements` | Empleado o Gerente | Entrada o salida (documentado en 6.2) | `sparePart.controller.ts:16` (`createStockMovement`) |
| GET | `/api/v1/manager/data/receipts` | Gerente | Recibos en solo lectura (documentado en 6.2) | `managerData.controller.ts:4` (`list`) |

**Reglas de negocio:**

| Regla | Dónde |
| --- | --- |
| Precio mayor que 0 (también `CHECK` en la base) | `validators/sparePart.validators.ts:11` (`amount`), `schema.sql:107` |
| Marca y modelo obligatorios (la pantalla limita a 50 caracteres, igual que la columna) | `sparePart.validators.ts:9-10`, `spare-parts.component.ts:36-42` |
| Si se indica `carId`, el auto debe existir | `services/sparePart.service.ts:39-42` |
| Búsqueda por marca o modelo, con `%` y `_` tomados literal | `sparePart.service.ts:20-30` (`listSpareParts` con `escapeLike`) |
| 20 refacciones por página | `paginate` y `PAGE_SIZE` de `services/car.service.ts:7-18` |

**Archivos involucrados:**

| Capa | Archivos |
| --- | --- |
| Frontend | `pages/spare-part-catalog/`, `pages/spare-part-detail/`, `pages/spare-parts/`, `services/spare-part.service.ts`, `models/spare-part.model.ts`, `pages/manager-table/` |
| Backend | `routes/sparePart.routes.ts`, `validators/sparePart.validators.ts`, `controllers/sparePart.controller.ts`, `services/sparePart.service.ts`, `models/sparePart.model.ts` |
| Base de datos | `spare_parts`, `cars`, `stock_movements`, `receipts` |

**Pruebas:** no tiene pruebas automáticas desde la limpieza; el catálogo y el detalle se revisaron a mano contra MySQL.

**Si te preguntan…**

- **¿El catálogo muestra solo refacciones disponibles?** No: `listSpareParts` no filtra por `status` ni `inventory_status` (`sparePart.service.ts:20-30`). Muestra también las vendidas y las que están fuera de almacén, con su estado.
- **¿Por qué una refacción puede tener `car_id`?** Porque la agencia desarma autos que ya no se pueden vender (estado `Spare parts`) y registra de cuál salió cada pieza.

---

## 7. Librerías

Esta sección lista **todas** las dependencias directas de los dos `package.json` y después da una ficha a cada librería que el código importa. Las que ya tienen ficha en la [sección 3](#3-tecnologías) solo llevan un enlace.

### Tabla de dependencias directas

**Backend (`CarWebCode/backend/package.json`)**

| Librería | Versión | Tipo | Para qué se usa en CarWeb | Archivo donde se usa |
| --- | --- | --- | --- | --- |
| `express` | `^5.3.0` | Producción | Servidor HTTP y rutas | `src/server.ts`, `src/routes/*.ts` |
| `cors` | `^2.8.6` | Producción | Solo el origen del frontend puede leer las respuestas | `src/server.ts:14` |
| `helmet` | `^8.3.0` | Producción | Cabeceras HTTP de seguridad | `src/server.ts:12` |
| `express-rate-limit` | `^8.7.5` | Producción | Límite de peticiones por IP (login, compras y ofertas) | `src/middlewares/rateLimit.ts` |
| `pdfkit` | `^0.21.0` | Producción | Generar el contrato en PDF | `src/services/contract.service.ts:6` |
| `dotenv` | `^18.0.9` | Producción | Carga el archivo `.env` | `src/app.ts:7`, `src/conf/dbConnection.ts:3` |
| `mysql2` | `^3.24.6` | Producción | *Pool* y consultas a MySQL | `src/conf/dbConnection.ts`, `src/services/`, `src/utils/transaction.ts` |
| `bcryptjs` | `^3.0.3` | Producción | Hash y comparación de contraseñas | `src/services/user.service.ts` |
| `jsonwebtoken` | `^9.0.3` | Producción | Firmar y verificar JWT | `services/user.service.ts`, `middlewares/auth.middleware.ts` |
| `express-validator` | `^7.3.2` | Producción | Reglas de validación de cada ruta, `validate` y `matchedData` | `src/validators/*.ts`, `middlewares/validate.ts`, `src/controllers/*.ts` |
| `@types/cors`, `@types/express`, `@types/jsonwebtoken`, `@types/node`, `@types/pdfkit`, `@types/supertest` | `^2.8.19`, `^5.0.6`, `^9.0.10`, `^26.6.5`, `^0.17.7`, `^7.2.1` | Desarrollo | Tipos de TypeScript; no generan código | Compilador |
| `supertest` | `^7.3.1` | Desarrollo | Peticiones HTTP falsas en pruebas | `tests/login.test.ts`, `cars.test.ts`, `appointments.test.ts` |
| `tsx` | `^4.23.15` | Desarrollo | Ejecuta TypeScript sin compilar (`npm run dev`) | `package.json` |
| `typescript` | `^7.0.2` | Desarrollo | Compilador (`npm run build`) | `tsconfig.json` |
| `vitest` | `^5.0.5` | Desarrollo | Pruebas (`npm test`) | `tests/*.test.ts` |

Se quitaron en la limpieza del 2026-12-13: `sequelize` (solo comprobaba la conexión; ahora lo hace un `SELECT 1`), `nodemon` (sin uso) y `@vitest/coverage-v8` (cobertura).

**Frontend (`CarWebCode/frontend/package.json`)**

| Librería | Versión | Tipo | Para qué se usa en CarWeb | Archivo donde se usa |
| --- | --- | --- | --- | --- |
| `@angular/core` | `^22.2.0` | Producción | Componentes, *signals*, inyección | Todos los `.ts` de `src/app/` |
| `@angular/common` | `^22.2.0` | Producción | `HttpClient`, *pipes* (`CurrencyPipe`, `DatePipe`), `isPlatformBrowser` | Servicios y páginas |
| `@angular/compiler` | `^22.2.0` | Producción | Compila plantillas (lo usa el *build*) | Indirecto |
| `@angular/forms` | `^22.2.0` | Producción | Formularios reactivos y `ngModel` | `login`, `appointment-modal`, `sell-my-car`, `manager-inventory`, `staff-management`, `employee-profile`, `spare-parts` |
| `@angular/platform-browser` | `^22.2.0` | Producción | Arranque en el navegador e hidratación | `src/main.ts`, `app.config.ts` |
| `@angular/platform-server` | `^22.2.0` | Producción | Motor de SSR; nadie lo importa directo, lo usa `@angular/ssr` | Indirecto |
| `@angular/router` | `^22.2.0` | Producción | Rutas, *guards*, `RouterLink` | `app.routes.ts`, `guards/`, páginas |
| `@angular/ssr` | `^22.2.4` | Producción | Renderizado en servidor | `src/server.ts`, `app.config.server.ts`, `app.routes.server.ts` |
| `@fortawesome/fontawesome-free` | `^6.7.2` | Producción | Íconos CSS | `angular.json` (`styles`) |
| `express` | `^5.1.0` | Producción | Servidor del SSR | `src/server.ts` |
| `rxjs` | `~7.8.0` | Producción | Observables y operadores (`map`, `finalize`, `catchError`) | Servicios y páginas |
| `tslib` | `^2.3.0` | Producción | Funciones auxiliares del código compilado (`importHelpers: true`) | Indirecto |
| `@angular/build`, `@angular/cli`, `@angular/compiler-cli` | `^22.2.4`, `^22.2.4`, `^22.2.0` | Desarrollo | `ng serve` y `ng build` | `angular.json` |
| `@tailwindcss/postcss`, `postcss`, `tailwindcss` | `^4.3.5`, `^8.5.33`, `^4.3.5` | Desarrollo | Generar el CSS de Tailwind | `.postcssrc.json`, `src/styles.css` |
| `@types/express`, `@types/node` | `^5.0.1`, `^22.12.0` | Desarrollo | Tipos | Compilador |
| `prettier` | `^3.8.1` | Desarrollo | Formato de código (`.prettierrc`); no lo llama ningún *script* | — |
| `typescript` | `~6.0.2` | Desarrollo | Compilador | `tsconfig*.json` |

El frontend ya no tiene pruebas: en la limpieza se quitaron `vitest`, `jsdom`, el *script* `test` y el *target* `test` de `angular.json`.

### Fichas de librerías importadas

Ya tienen ficha en la sección 3: [Express](#express), [MySQL y mysql2](#mysql-8-y-su-acceso-con-mysql2), [JWT / `jsonwebtoken`](#jwt-json-web-token), [Vitest](#vitest), [Tailwind CSS](#tailwind-css), [Angular SSR / `@angular/ssr`](#angular-ssr-renderizado-en-el-servidor) y [Angular](#angular).

#### `cors`

> **En una frase:** permite que una página de otro dominio llame a la API.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un *middleware* de Express que agrega las cabeceras CORS (`Access-Control-Allow-Origin`…) que el navegador exige para peticiones entre orígenes. |
| **¿Qué hace en CarWeb?** | Solo deja leer las respuestas al origen de `FRONTEND_ORIGIN` (por defecto `http://localhost:4200`). En desarrollo casi no se nota, porque el proxy de Angular hace que todo parezca del mismo origen. |
| **¿Cómo funciona?** | Responde las peticiones previas `OPTIONS` y agrega `Access-Control-Allow-Origin: <origen permitido>` a cada respuesta. Lo hace cumplir el navegador, no el servidor. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/server.ts:2` y `14`. |
| **¿Qué pasa si se borra?** | Quitar la dependencia: falla el `import`. Quitar solo la línea: con el proxy todo sigue igual; sin proxy (frontend en otro dominio), el navegador bloquea las respuestas. |
| **¿Cómo se haría en otra tecnología?** | Con `flask-cors` en Flask, limitado al dominio propio. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/server.ts (líneas 12–14)
    this.server.use(helmet());
    // Only the Angular app may read the API's responses from a browser.
    this.server.use(cors({ origin: process.env["FRONTEND_ORIGIN"] || "http://localhost:4200" }));
```

**Alternativa básica (Flask):**

```python
from flask import Flask
from flask_cors import CORS

app = Flask(__name__)
CORS(app, origins=["http://localhost:4200"])
```

#### `helmet`

> **En una frase:** agrega a cada respuesta las cabeceras HTTP de seguridad recomendadas.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un *middleware* de Express que pone unas 15 cabeceras de seguridad (`X-Content-Type-Options`, `X-Frame-Options`, `Strict-Transport-Security`…) y quita `X-Powered-By`. |
| **¿Qué hace en CarWeb?** | Protege todas las respuestas de la API, incluidos los errores, porque se registra antes que las rutas. |
| **¿Cómo funciona?** | `helmet()` devuelve un *middleware* que escribe las cabeceras antes de pasar la petición con `next()`. No cambia el cuerpo de la respuesta. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/server.ts:3` y `12`. |
| **¿Qué pasa si se borra?** | Quitar la dependencia: falla el `import` y no arranca. Quitar solo la línea: la app funciona igual, pero sin las cabeceras (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | Con `flask-talisman` en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/server.ts (líneas 10–12)
    // Configured here (not in start) so tests can use `server` without listening on a port.
    // Security headers (nosniff, frame protection, HSTS...) on every response, errors included.
    this.server.use(helmet());
```

**Alternativa básica (Flask):**

```python
from flask_talisman import Talisman

Talisman(app, frame_options="SAMEORIGIN", force_https=False)
```

#### `express-rate-limit`

> **En una frase:** cuenta las peticiones de cada IP y responde 429 cuando se pasa del límite.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un *middleware* de Express para limitar peticiones por IP en una ventana de tiempo. |
| **¿Qué hace en CarWeb?** | Dos limitadores en `middlewares/rateLimit.ts`: el del login (10 intentos **fallidos** cada 15 min) y el de escrituras públicas (10 POST cada 15 min en `/purchase-requests` y `/sale-offers`). |
| **¿Cómo funciona?** | Guarda en memoria un contador por IP. Con `skipSuccessfulRequests: true` solo cuentan las respuestas con error (≥ 400). Con `skip` se apaga mientras corren las pruebas. |
| **¿Dónde y cómo se utiliza?** | `middlewares/rateLimit.ts:10` (`publicWriteLimiter`) y `23` (`loginLimiter`); se usan en `routes/user.routes.ts:9` y `routes/trade.routes.ts:17` y `19`. Las pruebas los apagan con `NODE_ENV=test`. |
| **¿Qué pasa si se borra?** | Quitar la dependencia: falla el `import`. Quitar los limitadores: todo funciona, pero sin freno a la fuerza bruta ni al abuso (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | Con `Flask-Limiter` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/middlewares/rateLimit.ts (líneas 10–17)
export const publicWriteLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many requests from this device, please try again in a few minutes." },
  skip: (req) => req.method !== "POST" || skipInTests(),
});
```

**Alternativa básica (Flask-Limiter):**

```python
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

limiter = Limiter(get_remote_address, app=app)

@app.post("/api/v1/purchase-requests")
@limiter.limit("10 per 15 minutes")
def create_purchase_request():
    ...
```

#### `pdfkit`

> **En una frase:** crea archivos PDF desde Node.js, escribiendo el contenido paso a paso.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una librería que genera PDF con código (`text`, `fontSize`, `moveDown`), sin abrir un navegador. |
| **¿Qué hace en CarWeb?** | Arma el contrato en tamaño carta con los datos de la agencia, el cliente, el auto, la operación, las cláusulas y los espacios para firmar. El texto del contrato está en inglés. |
| **¿Cómo funciona?** | `PDFDocument` es un *stream*: se conecta a un archivo con `pipe` y `doc.end()` lo cierra. La promesa termina cuando el archivo emite `finish`. El número y el VIN también van en los metadatos. |
| **¿Dónde y cómo se utiliza?** | `renderContractPdf` (`CarWebCode/backend/src/services/contract.service.ts:103-156`); lo llama `generateContract`. |
| **¿Qué pasa si se borra?** | Falla el `import` y el backend no arranca. Es lo que pasa si alguien hace `git pull` sin `npm install`. |
| **¿Cómo se haría en otra tecnología?** | Con ReportLab en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/contract.service.ts (líneas 112–121)
    const out = createWriteStream(filePath);
    out.on("finish", () => resolvePromise());
    out.on("error", reject);
    doc.on("error", reject);
    doc.pipe(out);

    const { client, car } = data;
    doc.fontSize(18).text(AGENCY.name, { align: "center" });
    doc.fontSize(9).text(`${AGENCY.address} · ${AGENCY.phone}`, { align: "center" }).moveDown();
    doc.fontSize(14).text("Purchase and sale contract", { align: "center" });
```

**Alternativa básica (Python + ReportLab):**

```python
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

def render_contract(path, number, client, vin):
    pdf = canvas.Canvas(path, pagesize=letter)
    pdf.setTitle(f"Contract {number}")
    pdf.drawString(56, 730, f"Contract number: {number}")
    pdf.drawString(56, 710, f"Customer: {client}. VIN: {vin}")
    pdf.save()
```

#### `dotenv`

> **En una frase:** lee el archivo `.env` y pone sus valores en `process.env`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una librería que carga variables de entorno desde un archivo de texto `CLAVE=valor`. |
| **¿Qué hace en CarWeb?** | Carga el puerto, los datos de MySQL y `JWT_SECRET` sin escribirlos en el código. |
| **¿Cómo funciona?** | `dotenv.config()` lee `.env` del directorio actual y copia cada línea a `process.env`, sin pisar variables que ya existan. |
| **¿Dónde y cómo se utiliza?** | `src/app.ts:7`, `src/conf/dbConnection.ts:3`. |
| **¿Qué pasa si se borra?** | Quitar la dependencia: falla el `import`. Quitar las llamadas: `process.env["PORT"]` queda `undefined`, el `SELECT 1` de arranque falla y el servidor termina con código 1. |
| **¿Cómo se haría en otra tecnología?** | Con `python-dotenv` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/conf/dbConnection.ts (líneas 1–5)
import mysql from "mysql2/promise";
import dotenv from "dotenv";
dotenv.config();

const { DB_USER, DB_PORT, DB_HOST, DB_PASSWORD, DB_NAME } = process.env;
```

**Alternativa básica (Python):**

```python
import os
from dotenv import load_dotenv

load_dotenv()
DB_USER = os.environ["DB_USER"]
DB_NAME = os.environ["DB_NAME"]
```

#### `bcryptjs`

> **En una frase:** convierte contraseñas en un *hash* lento e irreversible.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una implementación en JavaScript puro del algoritmo bcrypt, que agrega una "sal" aleatoria y un costo configurable. |
| **¿Qué hace en CarWeb?** | Al registrar o cambiar contraseña: `bcrypt.hash(password, 10)`. Al iniciar sesión: `bcrypt.compare`. La tabla solo guarda `password_hash`. |
| **¿Cómo funciona?** | El costo 10 significa 2^10 rondas; eso hace lento probar millones de contraseñas. La sal va dentro del hash, por eso dos contraseñas iguales dan hashes distintos. |
| **¿Dónde y cómo se utiliza?** | `services/user.service.ts:46` (`compare` en `login`), `88` (`hash` en `registerStaff`) y `107` (`hash` en `updateStaff`). |
| **¿Qué pasa si se borra?** | Quitar la dependencia: falla el `import` y no arranca. Guardar la contraseña sin hash: el login seguiría funcionando, pero una fuga de la base expondría todas las contraseñas (fallo silencioso grave). |
| **¿Cómo se haría en otra tecnología?** | Con la librería `bcrypt` (o `argon2-cffi`) en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/user.service.ts (líneas 46–58)
  if (!user || !(await bcrypt.compare(password, user["password_hash"]))) {
    if (user) {
      // MySQL evaluates SET from left to right, so both expressions read the old
      // failed_attempts. The 3rd failure locks the account and restarts the count.
      await pool.execute(/* UPDATE staff SET locked_until = ..., failed_attempts = ... */);
    }
    throw new HttpError(401, "Invalid email or password.", { ok: false });
  }
```

**Alternativa básica (Python `bcrypt`):**

```python
import bcrypt

def hash_password(password: str) -> bytes:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt(rounds=10))

def check_password(password: str, stored: bytes) -> bool:
    return bcrypt.checkpw(password.encode(), stored)
```

#### `express-validator`

> **En una frase:** valida y limpia los datos de cada petición con cadenas de reglas, antes del controlador.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un conjunto de *middleware* para Express que validan `body`, `param`, `query` y `header` con cadenas de reglas (`isInt`, `isEmail`, `trim`, `custom`…). |
| **¿Qué hace en CarWeb?** | Valida **todas** las entradas de la API. Las reglas compartidas están en `validators/common.ts` y cada módulo arma sus listas (`createAppointmentRules`, `registerRules`…). `validate` responde 400 con el primer error y los controladores leen los datos limpios con `matchedData`. |
| **¿Cómo funciona?** | 1. Cada regla es un *middleware*: revisa su campo y guarda el resultado en `req`. <br>2. Los sanitizadores (`trim`, `toInt`, `customSanitizer`) cambian el valor. <br>3. `validate` llama `validationResult(req)`; si hay errores responde `400 { message }`. <br>4. `matchedData(req)` devuelve solo los campos que tienen regla, ya convertidos. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/validators/` (7 archivos), `middlewares/validate.ts:5-12` y cada controlador (`import { matchedData } from "express-validator"`). |
| **¿Qué pasa si se borra?** | Falla el `import` en los validadores y controladores: el backend no arranca. Si se quitara solo `validate` de una ruta, los errores no se responderían y el servicio recibiría datos sin revisar. |
| **¿Cómo se haría en otra tecnología?** | Con `pydantic` (ver la ficha de validadores en la sección 4). |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/validators/common.ts (líneas 53–58)
/** A real date and time; normalized to "YYYY-MM-DD HH:MM:SS". */
export const datetime = (field: string) =>
  body(field)
    .custom((value) => normalizeDatetime(value) !== null).withMessage(`${field} must be a valid datetime like 2026-11-20 16:00`)
    .bail()
    .customSanitizer(normalizeDatetime);
```

**Alternativa básica (función a mano, sin librería):**

```ts
export function parseId(value: unknown): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'id must be a positive integer');
  }
  return id;
}
```

#### `supertest`

> **En una frase:** hace peticiones HTTP a la app de Express sin abrir un puerto real.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una librería de pruebas que recibe una app de Express y permite encadenar `.get()`, `.set()`, `.send()` y revisar la respuesta. |
| **¿Qué hace en CarWeb?** | Prueba rutas completas (middleware, validador, controlador y servicio) con la base reemplazada por el *mock* de `tests/mockDb.ts`. |
| **¿Cómo funciona?** | Levanta la app en un puerto temporal en memoria, hace la petición y devuelve `status`, `headers` y `body`. Por eso `Server` configura Express en el constructor y solo escucha en `start()`. |
| **¿Dónde y cómo se utiliza?** | `tests/login.test.ts`, `cars.test.ts` y `appointments.test.ts`; la app se arma con `app()` de `tests/helpers.ts`. |
| **¿Qué pasa si se borra?** | Esas 3 suites fallan al importar; la app no se ve afectada. |
| **¿Cómo se haría en otra tecnología?** | Con el `test_client()` de Flask en `pytest`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/tests/cars.test.ts (líneas 26–30)
  it("answers 400 for an invalid page", async () => {
    const res = await request(app()).get("/api/v1/cars?page=0");
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("page must be a positive integer");
  });
```

**Alternativa básica (Flask `test_client`):**

```python
from app import app

def test_invalid_page():
    client = app.test_client()
    res = client.get("/api/v1/cars?page=0")
    assert res.status_code == 400
```

#### `node:crypto` (módulo de Node.js)

> **En una frase:** genera el token secreto de cada cita, calcula su hash y da nombres aleatorios a las fotos.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Módulo incluido en Node.js con funciones criptográficas: números aleatorios seguros, hashes, cifrado. |
| **¿Qué hace en CarWeb?** | `randomBytes(32)` crea el token del enlace del cliente, `createHash("sha256")` calcula el hash que se guarda en `manage_token_hash` y `randomUUID()` da nombre a cada foto subida. |
| **¿Cómo funciona?** | `randomBytes` usa el generador aleatorio del sistema operativo (impredecible). SHA-256 es de un solo sentido: del hash no se puede volver al token. |
| **¿Dónde y cómo se utiliza?** | `utils/manageToken.ts:1-15` (lo usan `appointment.service.ts`, `purchaseRequest.service.ts`, `saleOffer.service.ts` y `trade.service.ts`), `utils/photo.util.ts:1` (nombres de fotos) y `services/contract.service.ts` (nombre del respaldo del PDF). |
| **¿Qué pasa si se borra el código que lo usa?** | Sin él no hay token ni hash y la inserción falla por `manage_token_hash NOT NULL`. Si se cambiara por `Math.random()`, los tokens serían adivinables (fallo silencioso grave). |
| **¿Cómo se haría en otra tecnología?** | Con `secrets` y `hashlib` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/utils/manageToken.ts (líneas 1–15)
import { createHash, randomBytes } from "node:crypto";
// ...
export function hashManageToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
// ...
export function createManageToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("hex");
  return { token, hash: hashManageToken(token) };
}
```

**Alternativa básica (Python):**

```python
import hashlib
import secrets

manage_token = secrets.token_hex(32)
manage_token_hash = hashlib.sha256(manage_token.encode()).hexdigest()
```

#### `node:fs/promises` (módulo de Node.js)

> **En una frase:** guarda y borra en disco las fotos de las ofertas y los contratos en PDF.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | La versión con promesas del módulo de archivos de Node.js. |
| **¿Qué hace en CarWeb?** | `mkdir`, `writeFile` y `rm` en la carpeta `uploads/cars` (ignorada por Git). Para los contratos, `mkdir`, `access`, `rename` y `rm` en `storage/contracts`: `rename` pone el PDF terminado en su lugar (ver [`generateContract`](#generatecontract)). |
| **¿Cómo funciona?** | `savePhotos` crea la carpeta si no existe y escribe cada foto con un nombre aleatorio (`<uuid>.jpg`), para que nadie pueda adivinar la foto de otro cliente. `deletePhotos` las borra con `force: true` si la transacción falla. La carpeta se puede cambiar con `PHOTOS_FOLDER`. |
| **¿Dónde y cómo se utiliza?** | `utils/photo.util.ts:2` y `37-53`; lo llama `services/saleOffer.service.ts:87` y `147`. También en `services/contract.service.ts:3`. |
| **¿Qué pasa si se borra el código que lo usa?** | La oferta de venta falla con 500 y no se puede ofrecer ningún auto. Sin `deletePhotos`, quedarían fotos huérfanas en disco tras cada error (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | Con `pathlib` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/utils/photo.util.ts (líneas 37–46)
export async function savePhotos(photos: Photo[]): Promise<string[]> {
    await mkdir(PHOTOS_FOLDER, { recursive: true });
    const paths: string[] = [];
    for (const photo of photos) {
        const filePath = `${PHOTOS_FOLDER}/${randomUUID()}.${photo.extension}`;
        await writeFile(filePath, photo.buffer);
        paths.push(filePath);
    }
    return paths;
}
```

**Alternativa básica (Python `pathlib`):**

```python
from pathlib import Path
from uuid import uuid4

def save_photos(photos):
    folder = Path("uploads/cars")
    folder.mkdir(parents=True, exist_ok=True)
    paths = []
    for data, ext in photos:
        path = folder / f"{uuid4()}.{ext}"
        path.write_bytes(data)
        paths.append(str(path))
    return paths
```

#### `@angular/core` (signals e inyección)

> **En una frase:** el núcleo de Angular: componentes, *signals*, `inject()` y ciclo de vida.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El paquete base de Angular. Provee `@Component`, `@Injectable`, `signal`, `computed`, `linkedSignal`, `input`, `output` e `inject`. |
| **¿Qué hace en CarWeb?** | Todo el estado de las pantallas son *signals*. Por ejemplo, `AuthService` guarda la sesión en un solo `signal` y de él calcula `user`, `token`, `isManager` e `isEmployee` con `computed`. |
| **¿Cómo funciona?** | Un `signal` guarda un valor; un `computed` se recalcula solo cuando cambian los *signals* que lee. La plantilla se actualiza sola. `inject()` pide al inyector la instancia única de un servicio. |
| **¿Dónde y cómo se utiliza?** | En todos los archivos de `src/app/`; ejemplo en `services/auth.service.ts:20-27`. |
| **¿Qué pasa si se borra?** | No compila nada del frontend. |
| **¿Cómo se haría en otra tecnología?** | En JavaScript, con variables y una función que vuelve a dibujar cuando cambian. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/services/auth.service.ts (líneas 20–27)
  private readonly session = signal<Session | null>(this.restore());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly token = computed(() => this.session()?.token ?? null);
  private readonly role = computed(() => this.user()?.role.toLowerCase());
  readonly isManager = computed(() => this.role() === 'manager');
  /** Employees and managers (managers can do every employee task). */
  readonly isEmployee = computed(() => this.role() === 'employee' || this.isManager());
```

**Alternativa básica (JavaScript):**

```js
let user = JSON.parse(sessionStorage.getItem('carweb.session') ?? 'null')?.user;
const listeners = [];
const isManager = () => user?.role === 'manager';

function setUser(next) {
  user = next;
  listeners.forEach((render) => render());
}
listeners.push(() => { document.body.dataset.manager = isManager(); });
```

#### `@angular/common/http` (`HttpClient`)

> **En una frase:** el cliente HTTP de Angular con el que se habla con la API.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un servicio que hace peticiones HTTP y devuelve `Observable` con el JSON ya convertido. |
| **¿Qué hace en CarWeb?** | Todos los servicios lo usan. Se configura con `withFetch()`, que usa `fetch` por debajo (requerido para el SSR), y con `withInterceptors([authInterceptor])`, que agrega el token. |
| **¿Cómo funciona?** | La petición sale solo cuando alguien se suscribe (o cuando `rxResource` lo hace). Un código 4xx o 5xx llega como `HttpErrorResponse`, que `apiErrorText` convierte en mensaje. |
| **¿Dónde y cómo se utiliza?** | `app.config.ts:17`; `services/*.ts`; `utils/http-error.ts:4-12`. |
| **¿Qué pasa si se borra?** | Si se quita `provideHttpClient`, al abrir cualquier página aparece el error `NullInjectorError: No provider for HttpClient`. |
| **¿Cómo se haría en otra tecnología?** | Con `fetch` del navegador. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/services/car.service.ts (líneas 16–29)
  getCars(page: number, search?: string): Observable<Paginated<CarSummary>> {
    const params: Record<string, string | number> = { page };
    if (search) params['search'] = search;
    return this.http.get<Paginated<CarSummary>>(this.baseUrl, { params });
  }
  /** Emits `null` when the car does not exist (404). */
  getCar(id: number): Observable<CarDetail | null> {
    return this.http.get<CarDetail>(`${this.baseUrl}/${id}`).pipe(
      catchError((err: unknown) =>
        err instanceof HttpErrorResponse && err.status === 404 ? of(null) : throwError(() => err),
      ),
    );
```

**Alternativa básica (`fetch`):**

```js
export async function getCar(id) {
  const res = await fetch(`/api/v1/cars/${id}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
```

#### `@angular/router`

> **En una frase:** decide qué página mostrar según la URL.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El enrutador de Angular: asocia rutas con componentes, aplica *guards* y navega sin recargar la página. |
| **¿Qué hace en CarWeb?** | Define 18 rutas más el comodín, carga cada página bajo demanda (*lazy loading*) y, con `withComponentInputBinding`, pasa `:id` y `?token` como `input()`. |
| **¿Cómo funciona?** | Al navegar, recorre `routes` en orden, ejecuta `canActivate` y descarga el archivo de la página con `import()`. `RouterLink` crea enlaces; `router.navigate` navega desde código. |
| **¿Dónde y cómo se utiliza?** | `app.routes.ts:4-148`, `app.config.ts:15`, `guards/role.guard.ts`, `RouterLink` en las plantillas. |
| **¿Qué pasa si se borra?** | Sin `provideRouter`, `<router-outlet>` queda vacío y no se ve ninguna página. |
| **¿Cómo se haría en otra tecnología?** | Con varias páginas HTML separadas o con `location.hash` y un `switch`. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/app.routes.ts (líneas 32–39 y 109–111)
  {
    // Reached through the link given when the appointment is booked (?token=...).
    path: 'appointments/:id/manage',
    title: 'Your appointment | CarWeb',
    loadComponent: () =>
      import('./pages/manage-appointment/manage-appointment.component')
        .then((m) => m.ManageAppointmentComponent),
  },
  // ...
  {
    path: 'manager/inventory',
    canActivate: [managerGuard],
```

**Alternativa básica (JavaScript con `hash`):**

```js
const routes = {
  '#/cars': renderCatalog,
  '#/login': renderLogin,
};
function route() {
  (routes[location.hash] ?? renderHome)(document.querySelector('#app'));
}
window.addEventListener('hashchange', route);
route();
```

#### `@angular/forms`

> **En una frase:** formularios con validación integrada.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El módulo de formularios de Angular, con dos estilos: reactivos (`FormBuilder`, `Validators`) y de plantilla (`ngModel`). |
| **¿Qué hace en CarWeb?** | Formularios reactivos en el modal de cita, vender mi auto, inventario, personal, perfil y refacciones. `LoginComponent` usa `FormsModule` (`ngModel`). |
| **¿Cómo funciona?** | Cada control lleva sus validadores (`required`, `maxLength`, `pattern`, `email`). `form.invalid` dice si se puede enviar y `markAllAsTouched()` muestra los errores. |
| **¿Dónde y cómo se utiliza?** | `components/appointment-modal/appointment-modal.component.ts:48-73`, `pages/sell-my-car/sell-my-car.component.ts:84-99`, `pages/manager-inventory/`, `pages/staff-management/`, `pages/employee-profile/`, `pages/spare-parts/`, `pages/login/`. |
| **¿Qué pasa si se borra?** | Error de compilación en esas 7 pantallas. Si se quitan solo los validadores, el backend sigue rechazando datos malos, pero el usuario ve el error más tarde. |
| **¿Cómo se haría en otra tecnología?** | Con atributos HTML (`required`, `maxlength`, `pattern`) y `form.checkValidity()`. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/components/appointment-modal/appointment-modal.component.ts (líneas 48–62)
  readonly appointmentForm = this.fb.group({
    clientName: ['', [
      Validators.required,
      Validators.maxLength(100)
    ]],
    clientPhone: ['', [
      Validators.required,
      Validators.pattern(PHONE_PATTERN)
    ]],
    clientEmail: ['', [
      Validators.required,
      // ...
```

**Alternativa básica (HTML):**

```html
<form id="appointment">
  <input name="clientName" required maxlength="100">
  <input name="clientPhone" required pattern="[0-9+\-()\s]{7,15}">
  <input name="clientEmail" type="email" required maxlength="255">
  <button>Send</button>
</form>
<script>
  document.querySelector('#appointment').addEventListener('submit', (e) => {
    if (!e.target.checkValidity()) e.preventDefault();
  });
</script>
```

#### `@angular/platform-browser`

> **En una frase:** arranca Angular en el navegador y "hidrata" el HTML que llegó del servidor.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El paquete que conecta Angular con el DOM del navegador. |
| **¿Qué hace en CarWeb?** | `bootstrapApplication` inicia `AppComponent` y `provideClientHydration()` reutiliza el HTML prerenderizado en lugar de redibujarlo. |
| **¿Cómo funciona?** | Al cargar la página, Angular toma el `<app-root>` de `index.html` y monta ahí el árbol de componentes. |
| **¿Dónde y cómo se utiliza?** | `src/main.ts:1-6`, `src/main.server.ts`, `app.config.ts:16`. |
| **¿Qué pasa si se borra?** | La aplicación no arranca: la página queda en blanco. |
| **¿Cómo se haría en otra tecnología?** | Un `<script>` que al cargar llama a la función que dibuja la página. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/main.ts (líneas 1–6)
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent, appConfig)
  .catch((err) => console.error(err));
```

**Alternativa básica (JavaScript):**

```js
document.addEventListener('DOMContentLoaded', () => {
  const root = document.querySelector('#app');
  renderHome(root);
});
```

#### `rxjs`

> **En una frase:** la librería de flujos de datos asíncronos (Observables) que usa `HttpClient`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | *Reactive Extensions for JavaScript*: modela valores que llegan con el tiempo como `Observable` y los transforma con operadores. |
| **¿Qué hace en CarWeb?** | `map` saca `data` de las respuestas, `tap` guarda la sesión, `finalize` apaga el indicador de "cargando", `catchError` convierte un 404 en `null` y `switchMap` cambia de tabla en la vista del gerente. |
| **¿Cómo funciona?** | Los operadores se encadenan con `.pipe(...)`; nada ocurre hasta que alguien se suscribe con `.subscribe({ next, error })`. |
| **¿Dónde y cómo se utiliza?** | `services/auth.service.ts:29-35`, `services/appointment.service.ts:35-39`, `pages/manager-table/manager-table.component.ts:26-45`, `finalize` en casi todas las páginas. |
| **¿Qué pasa si se borra?** | `HttpClient` depende de RxJS: no compila el frontend. |
| **¿Cómo se haría en otra tecnología?** | Con promesas y `async/await`. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/services/auth.service.ts (líneas 29–35)
  login(credentials: LoginRequest): Observable<LoginResponse> {
    return this.userService.login(credentials).pipe(
      tap(({ user, token }) => {
        if (user && token) this.save({ user, token });
      }),
    );
  }
```

**Alternativa básica (promesas):**

```js
export async function login(credentials) {
  const res = await fetch('/api/v1/users/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  });
  const body = await res.json();
  if (body.user && body.token) sessionStorage.setItem('carweb.session', JSON.stringify(body));
  return body;
}
```

#### `@fortawesome/fontawesome-free`

> **En una frase:** la colección de íconos que aparece en tarjetas y menús.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una fuente de íconos gratuita; cada ícono se usa con una clase CSS (`fa-solid fa-car-side`). |
| **¿Qué hace en CarWeb?** | Íconos de las tarjetas del portal (`fa-calendar-check`, `fa-warehouse`, `fa-users`) y de las tablas del gerente. |
| **¿Cómo funciona?** | `angular.json` agrega `fontawesome.min.css` y `solid.min.css` al CSS global; no se importa desde TypeScript. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/frontend/angular.json` (`styles`), `pages/employee-home/employee-home.component.ts`, `pages/manager-home/manager-home.component.ts`, `models/manager-data.model.ts`. |
| **¿Qué pasa si se borra?** | Quitar la dependencia: `ng build` falla porque no encuentra los CSS de `angular.json`. Quitar solo las clases: la app funciona, pero sin íconos (fallo silencioso visual). |
| **¿Cómo se haría en otra tecnología?** | Con imágenes SVG propias en la carpeta `assets/`. |

**En el código de CarWeb:**

```json
// CarWebCode/frontend/angular.json (opción "styles" del build)
"styles": [
  "node_modules/@fortawesome/fontawesome-free/css/fontawesome.min.css",
  "node_modules/@fortawesome/fontawesome-free/css/solid.min.css",
  "src/styles.css"
],
```

**Alternativa básica (SVG):**

```html
<img src="/assets/icons/calendar.svg" alt="" width="24" height="24">
<span>Appointments</span>
```

---

## 8. Funciones y módulos

Esta sección baja al nivel de cada función. Las funciones con reglas de negocio llevan ficha; las auxiliares van en tablas cortas. Todas las rutas son relativas a `CarWebCode/backend/src/` (backend) o `CarWebCode/frontend/src/app/` (frontend).

### 8.1 Middleware y errores

#### `authenticateToken`

> **En una frase:** revisa que la petición traiga un JWT válido y guarda quién es el usuario en `req.auth`.

**Firma:** `authenticateToken(req: Request, res: Response, next: NextFunction): void` — `middlewares/auth.middleware.ts:13`

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un *middleware* de autenticación: responde "¿quién eres?". |
| **¿Qué hace en CarWeb?** | Protege todas las rutas del personal (inventario, personal, citas del personal, pruebas de manejo, movimientos, operaciones y tablas del gerente). |
| **¿Cómo funciona?** | 1. Quita `Bearer ` de la cabecera `Authorization`. <br>2. Si falta el token o `JWT_SECRET`, 401 "Authentication required". <br>3. `jwt.verify` revisa firma y vencimiento. <br>4. Exige `sub` y `role`; si algo falla, 401 "Invalid or expired token". <br>5. Guarda `req.auth = { userId, role }` (rol en minúsculas) y llama `next()`. |
| **¿Dónde y cómo se utiliza?** | No se pone sola en las rutas: va dentro de los arreglos `staffOnly` y `managerOnly` (`auth.middleware.ts:41-42`), que las rutas usan como `...staffOnly` o `...managerOnly`. |
| **¿Qué pasa si se borra?** | `staffOnly` y `managerOnly` dejan de compilar. Si solo se sacara del arreglo, `requireRole` vería `req.auth` vacío y respondería 403 a todos. |
| **¿Cómo se haría en otra tecnología?** | Un decorador de Flask con `PyJWT`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/middlewares/auth.middleware.ts (líneas 13–28)
export function authenticateToken(req: Request, res: Response, next: NextFunction): void {
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  const secret = process.env["JWT_SECRET"];
  if (!token || !secret) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }
  try {
    const decoded = jwt.verify(token, secret);
    if (typeof decoded === "string" || !decoded.sub || typeof decoded.role !== "string") throw new Error("invalid token");
    req.auth = { userId: Number(decoded.sub), role: decoded.role.toLowerCase() };
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired token" });
  }
}
```

**Alternativa básica (Flask + PyJWT):**

```python
import os, jwt
from functools import wraps
from flask import request, g, abort
def authenticate(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        try:
            token = request.headers["Authorization"].removeprefix("Bearer ")
            data = jwt.decode(token, os.environ["JWT_SECRET"], algorithms=["HS256"])
        except (KeyError, jwt.InvalidTokenError): abort(401)
        g.auth = {"user_id": int(data["sub"]), "role": data["role"].lower()}; return view(*args, **kwargs)
    return wrapper
```

#### `requireRole`, `staffOnly` y `managerOnly`

> **En una frase:** revisan el rol que ya validó `authenticateToken`; `staffOnly` y `managerOnly` juntan los dos pasos en un arreglo.

**Firmas:** `requireRole(roles: string[], message: string)` — `auth.middleware.ts:30` (no se exporta); `staffOnly` — `auth.middleware.ts:41`; `managerOnly` — `auth.middleware.ts:42`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | `requireRole` es una "fábrica de *middleware*": recibe los roles permitidos y devuelve la función que los revisa. Los dos arreglos son las únicas combinaciones que usa CarWeb. |
| **¿Qué hace en CarWeb?** | `staffOnly` deja pasar a `employee` o `manager`; `managerOnly`, solo a `manager`. Si no, 403 con un mensaje claro. |
| **¿Cómo funciona?** | Cada arreglo es `[authenticateToken, requireRole(...)]`. Express acepta varios *middleware* seguidos, así que la ruta escribe `...managerOnly` y el orden (primero autenticar, luego autorizar) siempre se respeta. El rol sale de `req.auth`, es decir, del token firmado, nunca del cuerpo. |
| **¿Dónde y cómo se utiliza?** | `routes/user.routes.ts:10-15`, `car.routes.ts:9-13`, `appointment.routes.ts:11-13`, `sparePart.routes.ts:10-11`, `testDrive.routes.ts:8` (`router.use`), `trade.routes.ts:25-38` y `routes/index.ts:20`. |
| **¿Qué pasa si se borra?** | Las rutas no compilan. Si se cambiara `managerOnly` por `staffOnly` en una ruta, un empleado podría cambiar precios, borrar autos o crear gerentes (escalada de privilegios silenciosa). |
| **¿Cómo se haría en otra tecnología?** | Un decorador de Flask que recibe los roles. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/middlewares/auth.middleware.ts (líneas 30–42)
function requireRole(roles: string[], message: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!roles.includes(req.auth?.role ?? "")) {
      res.status(403).json({ message });
      return;
    }
    next();
  };
}

/** Logged-in employees and managers (managers can do every employee task). */
export const staffOnly = [authenticateToken, requireRole(["employee", "manager"], "Access denied. Employee or manager role required.")];
export const managerOnly = [authenticateToken, requireRole(["manager"], "Access denied. Manager role required.")];
```

**Alternativa básica (Flask):**

```python
from functools import wraps
from flask import g, abort

def require_role(*roles):
    def decorator(view):
        @wraps(view)
        def wrapper(*args, **kwargs):
            if g.get("auth", {}).get("role") not in roles:
                abort(403)
            return view(*args, **kwargs)
        return wrapper
    return decorator
```

#### `errorHandler` y `notFoundHandler`

> **En una frase:** convierten cualquier error o ruta inexistente en una respuesta JSON `{ message }` sin filtrar detalles internos.

**Firmas:** `notFoundHandler(_req, res)` — `middlewares/errorHandler.ts:4`; `clientError(err)` — `errorHandler.ts:9` (no se exporta); `errorHandler(err: unknown, _req, res, _next)` — `errorHandler.ts:24`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El manejador de errores centralizado de Express (4 parámetros) y el manejador de "ruta no encontrada". |
| **¿Qué hace en CarWeb?** | Un `HttpError` sale con su código, su mensaje y sus campos extra (`details`, por ejemplo `missing` u `ok`). `clientError` reconoce los errores que son culpa del cliente: JSON inválido (400), cuerpo muy grande (413) y valores que MySQL rechaza (400). Cualquier otro error se imprime en la consola del servidor y el cliente solo recibe 500 "Internal server error". |
| **¿Cómo funciona?** | Se registran al final (`server.ts:20-21`). En Express 5, si una función `async` lanza, Express llama a `errorHandler` sin `try/catch`; por eso los controladores son de una o dos líneas. |
| **¿Dónde y cómo se utiliza?** | `server.ts:4` y `20-21`; atrapa todo lo que lanzan los servicios. Los errores de validación no llegan aquí: `validate` los responde antes (400). |
| **¿Qué pasa si se borra?** | Express usa su manejador por defecto: responde HTML con el error y, fuera de producción, incluye el *stack trace* (filtración de información). El frontend ya no podría leer `error.error.message`. |
| **¿Cómo se haría en otra tecnología?** | `@app.errorhandler(Exception)` en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/middlewares/errorHandler.ts (líneas 24–36)
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ ...err.details, message: err.message });
    return;
  }
  const known = clientError(err);
  if (known) {
    res.status(known.status).json({ message: known.message });
    return;
  }
  console.error(err);
  res.status(500).json({ message: "Internal server error" });
}
```

**Alternativa básica (Flask):**

```python
from flask import jsonify
from werkzeug.exceptions import HTTPException

@app.errorhandler(Exception)
def handle_error(error):
    if isinstance(error, HTTPException):
        return jsonify({"message": error.description}), error.code
    app.logger.exception(error)
    return jsonify({"message": "Internal server error"}), 500
```

| Pieza auxiliar | Archivo | Qué hace |
| --- | --- | --- |
| `HttpError(status, message, details?)` | `errors/HttpError.ts:1-11` | La única clase de error de CarWeb: código HTTP, mensaje y campos extra. |
| `validate(req, res, next)` | `middlewares/validate.ts:5-12` | Último eslabón de cada cadena de `express-validator`: si hay errores, 400 con el primer mensaje. |
| `loginLimiter`, `publicWriteLimiter` | `middlewares/rateLimit.ts:23`, `10` | Límites por IP para el login y para las solicitudes públicas de compra y venta. |

### 8.2 Autenticación y personal

#### `login` (servicio de usuarios)

> **En una frase:** valida correo y contraseña del personal y entrega un JWT.

**Firma:** `login(email: string, password: string)` — `services/user.service.ts:32`. La llama el controlador `login` (`controllers/user.controller.ts:5`). Respuesta: `{ ok, message, token, user: { id, name, email, role } }`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El servicio de inicio de sesión. |
| **¿Qué hace en CarWeb?** | Única puerta de entrada del personal. No hay registro de clientes. |
| **¿Cómo funciona?** | 1. Antes pasan `loginLimiter` (429 tras muchos intentos por IP) y `loginRules` (400 si falta correo o contraseña). <br>2. `SELECT` por correo con `?`, que también calcula `is_locked` con el reloj de MySQL. <br>3. Cuenta bloqueada → 423, aunque la contraseña sea correcta. <br>4. `bcrypt.compare`; si no hay usuario o no coincide, 401 con mensaje genérico y, si el usuario existe, suma un fallo (el tercero bloquea 15 min). <br>5. Acierto: reinicia el contador. <br>6. Si no hay `JWT_SECRET`, lanza error → 500. <br>7. `jwt.sign({ role }, secret, { subject, expiresIn: "8h" })`. |
| **¿Dónde y cómo se utiliza?** | `routes/user.routes.ts:9`; en el frontend lo llama `AuthService.login` (vía `UserService.login`). Pruebas en `tests/login.test.ts` (4). Ver también la ficha del [bloqueo de la cuenta](#bloqueo-de-la-cuenta-tras-3-intentos-fallidos). |
| **¿Qué pasa si se borra?** | El controlador no compila; nadie del personal puede entrar y todo el portal queda inaccesible. |
| **¿Cómo se haría en otra tecnología?** | Una ruta Flask con `bcrypt.checkpw` y `jwt.encode`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/user.service.ts (líneas 34–46)
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT staff_id, name, email, password_hash, LOWER(role) AS role,
            (locked_until IS NOT NULL AND locked_until > NOW()) AS is_locked
       FROM staff WHERE email = ? LIMIT 1`,
    [email],
  );
  const user = rows[0];

  // A locked account is rejected before checking the password, even if it is right.
  if (user && Number(user["is_locked"]) === 1) {
    throw new HttpError(423, `Too many failed attempts. The account is locked for ${LOCKOUT_MINUTES} minutes.`, { ok: false });
  }
  if (!user || !(await bcrypt.compare(password, user["password_hash"]))) {
```

**Alternativa básica (Flask):**

```python
import os, time, bcrypt, jwt
from flask import request, jsonify

@app.post("/api/v1/users/login")
def login():
    body = request.get_json() or {}
    user = db.execute("SELECT * FROM staff WHERE email = ?", (body.get("email"),)).fetchone()
    if not user or not bcrypt.checkpw(body.get("password", "").encode(), user["password_hash"]):
        return jsonify(message="Invalid email or password."), 401
    token = jwt.encode({"sub": str(user["staff_id"]), "role": user["role"].lower(),
                        "exp": int(time.time()) + 8 * 3600}, os.environ["JWT_SECRET"], "HS256")
    return jsonify(ok=True, token=token)
```

**Otras funciones de `services/user.service.ts`:**

| Función | Línea | Qué hace |
| --- | --- | --- |
| `catchConflict(work, message)` | 22 | Si MySQL responde `ER_DUP_ENTRY` o `ER_ROW_IS_REFERENCED_2`, lanza 409 con el mensaje dado. |
| `listStaff(search)` | 70 | Lista personal; `search` busca por nombre o id con `LIKE`. |
| `getStaff(id)` | 81 | Un miembro del personal (también el perfil propio, con `req.auth.userId`); 404 si no existe. |
| `registerStaff(s)` | 87 | `bcrypt.hash(password, 10)` e inserta. 201 con `staffId`. |
| `updateStaff(id, s, conflictMessage)` | 97 | Edita datos y rol; la contraseña solo si viene, y entonces también desbloquea la cuenta. El perfil propio usa la misma función sin dejar cambiar el rol. |
| `deleteStaff(id, currentId)` | 117 | `DELETE` físico; impide borrarse a sí mismo; 409 si tiene historial. |

Las reglas de los cuerpos (nombre, teléfono, correo, rol, contraseña) están en `validators/user.validators.ts:12-21`.

### 8.3 Catálogo e inventario

#### `catalogCondition` y `escapeLike`

> **En una frase:** arman el `WHERE` del catálogo público con filtros opcionales y sin riesgo de inyección.

**Firmas:** `escapeLike(value: string): string` — `services/car.service.ts:10`; `catalogCondition(filters: CarFilters): { where, params }` — `car.service.ts:26`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un "constructor de condiciones" SQL: genera el texto con `?` y, aparte, la lista de valores. |
| **¿Qué hace en CarWeb?** | Define qué es "visible en el catálogo" y aplica marca exacta, modelo exacto y búsqueda libre por palabras. |
| **¿Cómo funciona?** | 1. Siempre: `status = 'Available'`, `inventory_status = 'In stock'` y `sale_price IS NOT NULL`. <br>2. Agrega `brand = ?` y `model = ?` si vienen. <br>3. Por cada palabra de `search`, agrega `(brand LIKE ? OR model LIKE ?)` con `%palabra%`. <br>4. `escapeLike` antepone `\` a `%`, `_` y `\`. La intercalación `_ai_ci` ignora mayúsculas y acentos. |
| **¿Dónde y cómo se utiliza?** | `listCatalog` (`car.service.ts:44`), que la pasa a `paginate` (`car.service.ts:13`); `escapeLike` también en `services/sparePart.service.ts` (búsqueda de refacciones). |
| **¿Qué pasa si se borra?** | `listCatalog` no compila. Si se quita `escapeLike`, buscar `%` mostraría todos los autos (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | La misma función en Python devolviendo `(where, params)`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/car.service.ts (líneas 26–42)
export function catalogCondition(filters: CarFilters): { where: string; params: unknown[] } {
  const conditions = ["c.status = 'Available'", "c.inventory_status = 'In stock'", "c.sale_price IS NOT NULL"];
  const params: unknown[] = [];
  if (filters.brand) {
    conditions.push("c.brand = ?");
    params.push(filters.brand);
  }
  // ... lo mismo con filters.model
  for (const word of (filters.search ?? "").split(/\s+/).filter(Boolean)) {
    conditions.push("(c.brand LIKE ? OR c.model LIKE ?)");
    params.push(`%${escapeLike(word)}%`, `%${escapeLike(word)}%`);
  }
  return { where: conditions.join(" AND "), params };
}
```

**Alternativa básica (Python):**

```python
import re

def escape_like(value):
    return re.sub(r"([\\%_])", r"\\\1", value)

def build_catalog_condition(filters):
    where = ["status = 'Available'", "inventory_status = 'In stock'", "sale_price IS NOT NULL"]
    params = []
    for word in (filters.get("search") or "").split():
        where.append("(brand LIKE ? ESCAPE '\\' OR model LIKE ? ESCAPE '\\')")
        params += [f"%{escape_like(word)}%"] * 2
    return " AND ".join(where), params
```

#### `updateSalePrice`, `deleteCar` y `hasOperationInProgress`

> **En una frase:** cambian el precio de un auto o lo dan de baja, y lo protegen mientras se está vendiendo.

**Firmas:** `hasOperationInProgress(carId): Promise<boolean>` — `services/car.service.ts:125` (no se exporta); `updateSalePrice(id, salePrice, confirmLowerSalePrice)` — `car.service.ts:198`; `deleteCar(id)` — `car.service.ts:209`. Cuerpo de `PATCH /cars/updatePrice/:id`: `{ salePrice: number, confirmLowerSalePrice?: boolean }`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Reglas del inventario del gerente. |
| **¿Qué hace en CarWeb?** | `updateSalePrice` exige confirmación para vender por debajo del costo. `hasOperationInProgress` bloquea el cambio de estado (`updateCar`) y la baja (`deleteCar`) si hay una operación activa. |
| **¿Cómo funciona?** | `updatePriceRules` ya validó que el precio sea un número positivo. El servicio lee `purchase_price`; si el auto no existe o ya no está en inventario, 404; si el nuevo precio es menor y no viene `confirmLowerSalePrice: true`, 400. `hasOperationInProgress` hace `SELECT ... WHERE car_id = ? AND is_active = TRUE LIMIT 1`. `deleteCar` es una baja lógica: `inventory_status = 'Out of stock'`. |
| **¿Dónde y cómo se utiliza?** | Rutas `PATCH /cars/updatePrice/:id`, `PUT /cars/updateCar/:id` y `DELETE /cars/deleteCar/:id` (`routes/car.routes.ts:11-13`); pantalla `manager-inventory` (`savePrice`, `remove`). |
| **¿Qué pasa si se borra?** | Sin la confirmación, un error de dedo podría poner un auto a precio de pérdida. Sin `hasOperationInProgress`, se podría dar de baja un auto en plena venta. |
| **¿Cómo se haría en otra tecnología?** | Una ruta Flask con las mismas dos consultas. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/car.service.ts (líneas 198–206)
export async function updateSalePrice(id: number, salePrice: number, confirmLowerSalePrice: boolean): Promise<void> {
  const [cars] = await pool.execute<RowDataPacket[]>("SELECT purchase_price FROM cars WHERE car_id = ? AND inventory_status = 'In stock'", [id]);
  if (!cars[0]) throw new HttpError(404, CAR_NOT_FOUND);
  const purchasePrice = num(cars[0]["purchase_price"]);
  if (purchasePrice !== null && salePrice < purchasePrice && !confirmLowerSalePrice) {
    throw new HttpError(400, "the sale price is lower than the purchase price, confirm it to continue");
  }
  await pool.execute("UPDATE cars SET sale_price = ? WHERE car_id = ?", [salePrice, id]);
}
```

**Alternativa básica (Flask):**

```python
@app.patch("/api/v1/cars/updatePrice/<int:car_id>")
@authenticate
@require_role("manager")
def update_price(car_id):
    body = request.get_json() or {}
    price = body.get("salePrice")
    car = db.execute("SELECT purchase_price FROM cars WHERE car_id = ?", (car_id,)).fetchone()
    if car is None: return {"message": "the car could not be found"}, 404
    if price < car[0] and not body.get("confirmLowerSalePrice"):
        return {"message": "confirm the lower price"}, 400
    with db: db.execute("UPDATE cars SET sale_price = ? WHERE car_id = ?", (price, car_id))
    return {"salePrice": price}
```

#### `listTable` (tablas del gerente)

> **En una frase:** muestra al gerente una de 8 tablas, sin permitir elegir columnas ni tablas arbitrarias.

**Firma:** `listTable(key: string)` — `services/managerData.service.ts:49`. La lista blanca `TABLES` está en `managerData.service.ts:6-47`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un lector genérico de tablas con **lista blanca**. |
| **¿Qué hace en CarWeb?** | Alimenta `/manager/data/:table` (movimientos, citas, pruebas, inspecciones, operaciones, documentos, contratos y recibos). |
| **¿Cómo funciona?** | Busca la clave en `TABLES` con `Object.hasOwn` (así `__proto__` o `constructor` no cuentan como tablas); si no está, 404. El nombre de la tabla y las columnas salen del objeto fijo, nunca del usuario, así que no hay inyección aunque el SQL se arme con texto. |
| **¿Dónde y cómo se utiliza?** | `routes/index.ts:20` (`...managerOnly`) → `controllers/managerData.controller.ts:4`. |
| **¿Qué pasa si se borra?** | Las 8 tarjetas de "Database records" del portal del gerente muestran "Could not load table data.". |
| **¿Cómo se haría en otra tecnología?** | Un diccionario de tablas permitidas en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/managerData.service.ts (líneas 49–55)
export async function listTable(key: string) {
  const table = Object.hasOwn(TABLES, key) ? TABLES[key] : undefined;
  if (!table) throw new HttpError(404, "Table not found.");
  const columns = table.columns.map((column) => `\`${column}\``).join(", ");
  const [rows] = await pool.execute<RowDataPacket[]>(`SELECT ${columns} FROM \`${table.name}\` ORDER BY \`${table.orderBy}\``);
  return { table: table.name, columns: table.columns, rows };
}
```

**Alternativa básica (Flask):**

```python
TABLES = {
    "appointments": ("appointments", ["appointment_id", "client_name", "status"]),
    "receipts": ("receipts", ["receipt_number", "trade_id", "amount"]),
}
@app.get("/api/v1/manager/data/<key>")
@authenticate
@require_role("manager")
def manager_table(key):
    if key not in TABLES: return {"message": "Table not found."}, 404
    name, cols = TABLES[key]
    rows = db.execute(f"SELECT {', '.join(cols)} FROM {name}").fetchall()
    return {"table": name, "columns": cols, "rows": [list(r) for r in rows]}
```

**Funciones auxiliares de catálogo e inventario (`services/car.service.ts`):**

| Nombre | Línea | Qué hace |
| --- | --- | --- |
| `paginate(sql, countSql, params, page, map)` | 13 | Dos consultas (página de 20 y `COUNT(*)`); calcula `totalPages`. |
| `listCatalog(page, filters)` | 44 | Catálogo público; la primera foto como `photoUrl`. |
| `getCatalogCar(id)` | 58 | Detalle sin campos internos; 404 si no existe; agrega `isAvailable`. |
| `toInventoryCar(row)` | 96 | Fila `snake_case` → objeto `camelCase`. |
| `prepareCar(data)` | 131 | Rellena valores por defecto y revisa el precio de venta contra el de compra. |
| `saveCar(work)` | 147 | Ejecuta el alta o edición y traduce un VIN o placas repetidos a 409. |
| `listInventory`, `createCar`, `updateCar` | 157, 164, 180 | CRUD del inventario del gerente (ver 6.2). |

Las reglas de los 18 campos del auto están en `validators/car.validators.ts:26-42`.

### 8.4 Citas

#### `createAppointment`

> **En una frase:** crea la cita dentro de una transacción, genera su token secreto y lo devuelve una sola vez.

**Firma:** `createAppointment(input: NewAppointment)` — `services/appointment.service.ts:14`. Devuelve `{ appointmentId, status: "Pending", manageToken }`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El caso de uso "agendar cita". |
| **¿Qué hace en CarWeb?** | Es el único lugar donde el token de la cita existe en claro; en la base solo queda su hash. |
| **¿Cómo funciona?** | 1. `createManageToken()` (`utils/manageToken.ts:12`) genera 32 bytes aleatorios (64 caracteres hex) y su SHA-256; la misma función usa la solicitud de compra. <br>2. `withTransaction`: si hay `carId`, `SELECT ... FOR UPDATE` del auto; 404 si no existe, 409 si no está `Available`. <br>3. `INSERT` con el hash. <br>4. Si la UNIQUE `(client_email, appointment_datetime)` rechaza la fila, 409 "You already have an appointment at this date and time". |
| **¿Dónde y cómo se utiliza?** | `routes/appointment.routes.ts:8` (`POST /appointments`, con `createAppointmentRules`) → `controllers/appointment.controller.ts:5`. Pruebas en `tests/appointments.test.ts` (5). |
| **¿Qué pasa si se borra?** | `POST /appointments` no compila; ningún cliente puede agendar ni ofrecer su auto (la oferta necesita una cita). Sin el `FOR UPDATE`, dos peticiones simultáneas podrían pasar ambas la revisión del auto. |
| **¿Cómo se haría en otra tecnología?** | Una función Python con `secrets`, `hashlib` y `BEGIN IMMEDIATE`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/appointment.service.ts (líneas 14–30)
export async function createAppointment(input: NewAppointment) {
  const { token, hash } = createManageToken();
  try {
    const appointmentId = await withTransaction(async (conn) => {
      // A sale evaluation may have no car yet; any other appointment needs an available one.
      if (input.carId !== null) {
        const [cars] = await conn.execute<RowDataPacket[]>("SELECT status FROM cars WHERE car_id = ? FOR UPDATE", [input.carId]);
        if (!cars[0]) throw new HttpError(404, "Car not found");
        if (cars[0]["status"] !== "Available") throw new HttpError(409, "The car is not available for appointments");
      }
      const [result] = await conn.execute<ResultSetHeader>(
        // ... INSERT INTO appointments (...) VALUES (?, ?, ?, ?, ?, ?, ?)
      );
      return result.insertId;
    });
    return { appointmentId, status: "Pending", manageToken: token };
```

**Alternativa básica (Python + sqlite3):**

```python
import hashlib, secrets

def create_appointment(db, data):
    token = secrets.token_hex(32)
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    db.execute("BEGIN IMMEDIATE")  # bloquea escrituras de otros hasta COMMIT
    try:
        car = db.execute("SELECT status FROM cars WHERE car_id = ?", (data["carId"],)).fetchone()
        if car is None or car[0] != "Available":
            raise ValueError("CAR_NOT_AVAILABLE")
        cur = db.execute("INSERT INTO appointments (client_email, car_id, manage_token_hash, appointment_datetime)"
                         " VALUES (?, ?, ?, ?)", (data["clientEmail"], data["carId"], token_hash, data["datetime"]))
        db.commit()
        return {"appointmentId": cur.lastrowid, "status": "Pending", "manageToken": token}
    except Exception:
        db.rollback(); raise
```

#### `updateAppointmentStatus`

> **En una frase:** confirma, rechaza o cancela una cita en una sola sentencia que también valida la transición.

**Firma:** `updateAppointmentStatus(appointmentId, status: StatusAction, staffId, reason?): Promise<void>` — `services/appointment.service.ts:69`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una "máquina de estados" escrita en el `WHERE` de un `UPDATE`. |
| **¿Qué hace en CarWeb?** | Guarda quién decidió (`decision_by`), el motivo y, al confirmar, asigna al empleado responsable si no había. Al rechazar o cancelar, también cancela la operación ligada y libera el auto apartado (D9). |
| **¿Cómo funciona?** | 1. Sin motivo para rechazar o cancelar → 409. <br>2. El `UPDATE` solo afecta la fila si el estado actual permite el cambio: de `Pending` a cualquiera de los tres (`statusRules` ya limitó `status` a `Confirmed`, `Rejected` o `Cancelled`), o de `Confirmed` a `Cancelled`. <br>3. Si `affectedRows` es 0 → 409. <br>4. Todo corre dentro de `withTransaction`, para que la cita y `cancelLinkedTrade` se guarden juntos. |
| **¿Dónde y cómo se utiliza?** | Ruta `PATCH /appointments/:id/status` (`routes/appointment.routes.ts:12`) → `controllers/appointment.controller.ts:15`, que pasa `req.auth.userId`. Pantalla `employee-appointments`. |
| **¿Qué pasa si se borra?** | La bandeja del personal no puede decidir citas. Si se quita la condición de estado, se podría "confirmar" una cita ya cancelada. |
| **¿Cómo se haría en otra tecnología?** | El mismo `UPDATE ... WHERE status = ...` desde Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/appointment.service.ts (líneas 71–84)
  const updated = await withTransaction(async (conn) => {
    const [result] = await conn.execute<ResultSetHeader>(
      `UPDATE appointments
          SET status = ?, decision_by = ?, cancel_reason = ?,
              -- whoever confirms becomes the responsible employee, unless one was already assigned
              employee_id = IF(? = 'Confirmed', COALESCE(employee_id, ?), employee_id)
        WHERE appointment_id = ?
          AND (status = 'Pending' OR (status = 'Confirmed' AND ? = 'Cancelled'))`,
      [status, staffId, status === "Confirmed" ? null : (reason ?? null), status, staffId, appointmentId, status],
    );
    if (result.affectedRows === 0) return false;
    if (status !== "Confirmed") await cancelLinkedTrade(conn, appointmentId);
    return true;
  });
```

**Alternativa básica (Python):**

```python
def update_status(db, appointment_id, status, staff_id, reason=None):
    with db:
        cur = db.execute(
            """UPDATE appointments SET status = ?, decision_by = ?, cancel_reason = ?
               WHERE appointment_id = ?
                 AND (status = 'Pending' OR (status = 'Confirmed' AND ? = 'Cancelled'))""",
            (status, staff_id, reason, appointment_id, status))
    return cur.rowcount > 0
```

#### `modifyAppointment` y `cancelAppointment`

> **En una frase:** el autoservicio del cliente para mover o cancelar su cita con el token.

**Firmas:** `modifyAppointment(id, token, newSlot)` — `services/appointment.service.ts:172`, cuerpo `{ token, newDatetime: "YYYY-MM-DD HH:MM" }`; `cancelAppointment(id, token, reason)` — `appointment.service.ts:214`, cuerpo `{ token, confirm: true, reason? }`. Ambas usan `lockOwnAppointment` (`appointment.service.ts:107`).

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Dos funciones del servicio, cada una dentro de una transacción. |
| **¿Qué hace en CarWeb?** | Cumplen US-07 y US-08: cambio, notificación al empleado y bitácora se guardan juntos o no se guarda nada. |
| **¿Cómo funciona?** | 1. `modifyRules` / `cancelRules` ya validaron id, token, fecha real en horario de atención y `confirm: true`. <br>2. `lockOwnAppointment`: `SELECT ... WHERE appointment_id = ? AND manage_token_hash = ? FOR UPDATE`; 404 si no coincide (mismo mensaje con id o token incorrectos); 409 si el estado no es `Pending` o `Confirmed`. <br>3. Modificar: 422 si es una cita de compra y la nueva fecha pasa el fin de la reserva (D3); 409 si faltan menos de 2 h o el horario está ocupado (mismo cliente, auto o empleado); 400 si la hora es la misma. <br>4. Cancelar: también cancela la operación ligada con `cancelLinkedTrade` (D9). <br>5. `UPDATE`, notificación al empleado (si hay) e `INSERT appointment_logs`. |
| **¿Dónde y cómo se utiliza?** | Rutas `PATCH /appointments/:id/modify` y `/cancel` (`routes/appointment.routes.ts:17-18`) → `controllers/appointment.controller.ts:30` y `34`; pantalla `manage-appointment`. |
| **¿Qué pasa si se borra?** | El cliente ya no puede administrar su cita; solo el personal podría cambiarla. |
| **¿Cómo se haría en otra tecnología?** | Una ruta Flask con `with db:` y las mismas consultas. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/appointment.service.ts (líneas 189–202)
    const previousSlot: string = appointment["appointment_datetime"];
    if (fromSqlDatetime(previousSlot).getTime() - Date.now() < TWO_HOURS) {
      throw new HttpError(409, "appointments cannot be changed less than 2 hours before, please call the dealership");
    }
    if (previousSlot === newSlot) throw new HttpError(400, "the new time is the same as the current one");

    // Taken if the customer already has an appointment then, or the car or the employee is busy.
    const [taken] = await conn.execute<RowDataPacket[]>(
      `SELECT appointment_id FROM appointments
        WHERE appointment_datetime = ? AND appointment_id <> ?
          AND (client_email = ? OR (status IN ('Pending', 'Confirmed') AND (car_id = ? OR employee_id = ?)))`,
      [newSlot, id, appointment["client_email"], appointment["car_id"], appointment["employee_id"]],
    );
    if (taken[0]) throw new HttpError(409, "the new time slot is not available, please choose another one");
```

**Alternativa básica (Flask):**

```python
@app.patch("/api/v1/appointments/<int:aid>/cancel")
def cancel(aid):
    body = request.get_json() or {}
    if body.get("confirm") is not True: return {"message": "The cancellation must be confirmed"}, 400
    token_hash = hashlib.sha256(body.get("token", "").encode()).hexdigest()
    with db:
        row = db.execute("SELECT client_email FROM appointments WHERE appointment_id = ? AND manage_token_hash = ?"
                         " AND status IN ('Pending', 'Confirmed')", (aid, token_hash)).fetchone()
        if row is None: return {"message": "appointment has not been found"}, 404
        db.execute("UPDATE appointments SET status = 'Cancelled' WHERE appointment_id = ?", (aid,))
        db.execute("INSERT INTO appointment_logs (client_email, appointment_id, action) VALUES (?, ?, 'Cancelled')", (row[0], aid))
    return {"status": "Cancelled"}
```

**Funciones auxiliares de citas:**

| Nombre | Archivo | Qué hace |
| --- | --- | --- |
| `createAppointmentRules`, `statusRules`, `rescheduleRules`, `modifyRules`, `cancelRules` | `validators/appointment.validators.ts:9-26` | Validan nombre, teléfono, correo, tipo, auto, fecha, token y confirmación. |
| `appointmentDatetime(field)` | `validators/common.ts:61` | Fecha real, futura, ≤ 30 días y en horario de atención (`isBusinessHour`). |
| `listAppointments()` | `services/appointment.service.ts:41` | `JOIN` con auto y empleado, más recientes primero. |
| `rescheduleAppointment(id, datetime)` | `appointment.service.ts:88` | `UPDATE ... LEFT JOIN` que solo cambia si el cliente no tiene otra cita a esa hora. |
| `getManagedAppointment(id, token)` | `appointment.service.ts:128` | Cita + `canModify`, `canCancel` y la oferta de venta, para la página del cliente. |
| `toSqlDatetime`, `fromSqlDatetime`, `isBusinessHour`, `businessSlots` | `utils/schedule.ts:5`, `11`, `17`, `25` | Conversión de fechas y horario de atención. |

### 8.5 Compra-venta y motor de precios

#### `calculatePrice` (motor de precios)

> **En una frase:** la única función que calcula precios en CarWeb; recibe todos los datos y devuelve el desglose.

**Firma:** `calculatePrice(input: PriceInput, config: PricingConfig = PRICING): PriceBreakdown` — `services/pricing.engine.ts:21`. Lanza `HttpError(422, PRICE_NOT_AVAILABLE)`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una **función pura**: con los mismos datos siempre da el mismo resultado y no lee ni escribe nada externo (base, reloj, red). |
| **¿Qué hace en CarWeb?** | Calcula el precio de compra (US-09), la estimación de venta (US-10) y el desglose que se muestra (US-11). |
| **¿Cómo funciona?** | 1. Rechaza un precio base nulo o ≤ 0 (422). <br>2. Convierte a centavos (`toCents`, `pricing.engine.ts:9`). <br>3. Resta kilometraje (por cada 1 000 km sobre lo esperado, con tope) y llantas o daños. <br>4. En compra suma cargo administrativo y financiamiento, o resta el descuento de contado; en venta resta el margen de la agencia. <br>5. Si el final no es positivo, 422. <br>6. Regresa a pesos y marca `isEstimate` en ventas. |
| **¿Dónde y cómo se utiliza?** | `priceOrAlert` en `services/pricing.service.ts:47`, que usan `quoteCar` (`57`) y `estimateOffer` (`79`); reglas en `config/pricing.ts`. Pruebas en `tests/pricing.engine.test.ts` (5). |
| **¿Qué pasa si se borra?** | No compilan `pricing.service.ts` ni la compra ni la venta. Si se cambia una regla de `config/pricing.ts`, cambian todos los precios sin aviso, aunque las pruebas del motor lo detectarían. |
| **¿Cómo se haría en otra tecnología?** | La misma función en Python con `Decimal` o enteros en centavos. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/pricing.engine.ts (líneas 31–38 y 68–71)
  // Mileage: only above the expected mileage, per complete 1,000 km, with a cap.
  const ageYears = Math.max(1, input.currentYear - input.year);
  const extraKm = Math.max(0, input.mileage - config.expectedKmPerYear * ageYears);
  const mileagePercent = Math.min(
    config.mileage.maxPercent,
    Math.floor(extraKm / 1000) * config.mileage.percentPer1000Km,
  );
  const mileageCents = clean(-percentOf(base, mileagePercent));
  // ...
  const finalCents = base + mileageCents + damageAdjustment + totalCharges - totalDiscounts;

  if (finalCents <= 0) {
    throw new HttpError(422, PRICE_NOT_AVAILABLE);
```

**Alternativa básica (Python):**

```python
def calculate_price(base, year, mileage, current_year, trade_type, payment=None):
    if not base or base <= 0:
        raise PriceNotAvailable()
    cents = round(base * 100)
    extra_km = max(0, mileage - 15_000 * max(1, current_year - year))
    mileage_cut = round(cents * min(20, (extra_km // 1000) * 0.5) / 100)
    charges = 350_000 + (round(cents * 0.02) if payment == "Financing" else 0) if trade_type == "Purchase" else 0
    discounts = round(cents * (0.01 if payment == "Cash" else 0)) if trade_type == "Purchase" else round(cents * 0.15)
    final = cents - mileage_cut + charges - discounts
    if final <= 0:
        raise PriceNotAvailable()
    return final / 100
```

#### `requestPurchase`

> **En una frase:** aparta un auto 72 horas y crea toda la solicitud de compra en una sola transacción.

**Firma:** `requestPurchase(input: PurchaseRequestInput)` — `services/purchaseRequest.service.ts:51`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El caso de uso "solicitar comprar un auto" (US-09). |
| **¿Qué hace en CarWeb?** | Calcula el precio, aparta el auto, asigna empleado y crea cita, operación, desglose, documentos y notificación; devuelve el token del enlace una sola vez. |
| **¿Cómo funciona?** | Ver los pasos en [6.4](#64-flujo-4-solicitud-de-compra-venta-y-precio). La clave es el apartado: un `UPDATE ... WHERE status = 'Available'` que debe cambiar exactamente 1 fila. Como MySQL bloquea la fila al actualizarla, dos peticiones simultáneas para el mismo auto se procesan una tras otra, y la segunda encuentra el auto ya `Reserved` (409). Después del `COMMIT` van los correos y el log. |
| **¿Dónde y cómo se utiliza?** | `POST /purchase-requests` (`routes/trade.routes.ts:17`, con `publicWriteLimiter` y `purchaseRequestRules`) → `controllers/trade.controller.ts:24`. |
| **¿Qué pasa si se borra?** | `POST /purchase-requests` no compila. Sin el `WHERE status = 'Available'`, dos clientes podrían apartar el mismo auto (la UNIQUE de `active_car_id` lo frenaría, pero con un error menos claro). |
| **¿Cómo se haría en otra tecnología?** | El mismo `UPDATE` condicional desde Python, revisando `cursor.rowcount`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/purchaseRequest.service.ts (líneas 57–59 y 68–74)
    result = await withTransaction(async (conn) => {
      // The price is always calculated here (404 if the car is not Available, 422 without a base price).
      const breakdown = await quoteCar(input.carId, input.paymentMethod, conn);
      // ...
      // ONE conditional update: if another customer got the car first, 0 rows change.
      // It also locks the car's row, so requests for the same car go one at a time from here.
      const [reserved] = await conn.execute<ResultSetHeader>(
        "UPDATE cars SET status = 'Reserved' WHERE car_id = ? AND status = 'Available'",
        [input.carId],
      );
      if (reserved.affectedRows !== 1) throw new HttpError(409, CAR_TAKEN);
```

**Alternativa básica (Python):**

```python
def reserve_car(db, car_id):
    cur = db.execute(
        "UPDATE cars SET status = 'Reserved' WHERE car_id = ? AND status = 'Available'",
        (car_id,),
    )
    return cur.rowcount == 1

with db:
    if not reserve_car(db, car_id):
        raise ConflictError("This car was just reserved by someone else.")
    # ... insertar cita, operación y documentos
```

#### `cancelLinkedTrade` (regla D9)

> **En una frase:** cuando una cita se cancela o se rechaza, cancela también la operación que nació de ella.

**Firma:** `cancelLinkedTrade(conn: PoolConnection, appointmentId: number): Promise<{ tradeId, carReleased } | null>` — `services/trade.service.ts:224`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una función que recibe la conexión de una transacción ya abierta, para que su trabajo se confirme o se deshaga junto con el de quien la llama. |
| **¿Qué hace en CarWeb?** | Evita operaciones "huérfanas": si la cita ya no existe, la operación se cancela y un auto apartado vuelve al catálogo. |
| **¿Cómo funciona?** | Busca la operación activa de la cita con `FOR UPDATE`; la marca `Cancelled` e inactiva y, si era compra, ejecuta `UPDATE cars SET status = 'Available' WHERE ... AND status = 'Reserved'`. Devuelve si liberó el auto. |
| **¿Dónde y cómo se utiliza?** | Rechazo o cancelación del personal (`services/appointment.service.ts:82`), cancelación del cliente (`appointment.service.ts:218`) y cancelación de la solicitud (`services/trade.service.ts:284`). |
| **¿Qué pasa si se borra?** | No compilan esos dos servicios. Sin la llamada, una cita cancelada dejaría el auto `Reserved` hasta que la tarea de 72 h lo liberara (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | Una función Python que recibe el cursor de la transacción. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/trade.service.ts (líneas 231–238)
  const tradeId = Number(row["trade_id"]);
  await conn.execute("UPDATE trades SET status = 'Cancelled', is_active = FALSE WHERE trade_id = ?", [tradeId]);
  let carReleased = false;
  if (row["trade_type"] === "Purchase" && row["car_id"] !== null) {
    const [result] = await conn.execute<ResultSetHeader>("UPDATE cars SET status = 'Available' WHERE car_id = ? AND status = 'Reserved'", [row["car_id"]]);
    carReleased = result.affectedRows === 1;
  }
  return { tradeId, carReleased };
```

**Alternativa básica (Python):**

```python
def cancel_linked_trade(db, appointment_id):
    row = db.execute("SELECT trade_id, trade_type, car_id FROM trades WHERE appointment_id = ? "
                     "AND is_active = 1 AND status = 'In progress'", (appointment_id,)).fetchone()
    if row is None:
        return None
    trade_id, trade_type, car_id = row
    db.execute("UPDATE trades SET status = 'Cancelled', is_active = 0 WHERE trade_id = ?", (trade_id,))
    if trade_type == "Purchase" and car_id is not None:
        db.execute("UPDATE cars SET status = 'Available' WHERE car_id = ? AND status = 'Reserved'", (car_id,))
    return trade_id
```

#### `createSaleOffer`

> **En una frase:** convierte la oferta aceptada del cliente en un auto, una operación de venta y su papeleo, todo o nada.

**Firma:** `createSaleOffer(input: SaleOfferInput)` — `services/saleOffer.service.ts:56`. Respuesta 201: `{ message, tradeId, carId, status, estimatedPrice, label, breakdown, documents }`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El caso de uso "ofrecer mi auto en venta" (US-10). |
| **¿Qué hace en CarWeb?** | Crea la solicitud de venta y avisa a un empleado. |
| **¿Cómo funciona?** | 1. `saleOfferRules` ya exigió `acceptEstimate: true`, VIN y datos del auto (`validators/trade.validators.ts:18-28`). <br>2. `checkPhotos` (`saleOffer.service.ts:45`) revisa de 3 a 10 fotos reales. <br>3. Recalcula la estimación con `estimateSale` (no confía en el navegador). <br>4. En una transacción: cita válida por hash del token, límite de 3 operaciones, empleado, fotos en disco, auto, operación, desglose, 5 documentos, notificación y bitácora. <br>5. Si algo falla, borra las fotos (una transacción no puede deshacer archivos). <br>6. Después del `COMMIT`, correos y log. |
| **¿Dónde y cómo se utiliza?** | `POST /sale-offers` (`routes/trade.routes.ts:19`) → `controllers/trade.controller.ts:30`. |
| **¿Qué pasa si se borra?** | El paso 3 de "Sell my car" no compila. Sin el `deletePhotos` del `catch`, cada error dejaría fotos huérfanas en `uploads/cars`. |
| **¿Cómo se haría en otra tecnología?** | Una función Python con `with db:` y un `try/except` que borre los archivos. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/saleOffer.service.ts (líneas 56–60 y 145–150)
export async function createSaleOffer(input: SaleOfferInput) {
  const photos = checkPhotos(input.photos);
  // Calculated again here: a price sent by the browser is never trusted.
  const estimate = await estimateSale(input.car);
  const price = estimate.estimatedPrice;
  // ...
  } catch (error) {
    // Nothing was saved in the database, so the photos go too.
    await deletePhotos(saved);
    if (isDuplicateEntry(error, "vin")) throw new HttpError(409, "A car with this VIN is already registered.");
    if (isDuplicateEntry(error)) throw new HttpError(409, "This request was already created.");
    throw error;
```

**Alternativa básica (Python):**

```python
def offer(db, data, photos):
    if data.get("acceptEstimate") is not True:
        raise BadRequest("The estimate must be accepted to create the sale request.")
    estimate = estimate_price(db, data)          # se recalcula en el servidor
    saved = []
    try:
        with db:
            saved = save_photos(photos)
            car_id = insert_offered_car(db, data, saved)
            insert_sale_trade(db, car_id, estimate)
    except Exception:
        delete_photos(saved); raise
```

#### `updateListingPrice`

> **En una frase:** deja al cliente pedir más por su auto, con tope y con tiempo de espera.

**Firma:** `updateListingPrice(tradeId, token, listingPrice)` — `services/saleOffer.service.ts:155`. Cuerpo: `{ token, listingPrice: number }`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | La única acción del cliente sobre una solicitud de venta ya creada, además de cancelarla. |
| **¿Qué hace en CarWeb?** | Permite subir el precio pedido hasta 10 % sobre la estimación, una vez cada 24 horas. |
| **¿Cómo funciona?** | 1. `listingPriceRules` exige un número ≥ 20 000. <br>2. Une operación y cita comparando el hash del token, con `FOR UPDATE`. <br>3. Calcula `in_cooldown` **en MySQL**, con el mismo reloj que guardó `last_price_edit`. <br>4. 404 si no coincide; 409 si no está `In progress` o está en espera; 400 si supera el tope. <br>5. `UPDATE`, notificación y bitácora; `COMMIT`. |
| **¿Dónde y cómo se utiliza?** | `PATCH /sale-offers/:id/listing-price` (`routes/trade.routes.ts:20`) → `controllers/trade.controller.ts:34`; `ManageAppointmentComponent.changeListingPrice` (`pages/manage-appointment/manage-appointment.component.ts:135`). |
| **¿Qué pasa si se borra?** | El cliente no puede cambiar su precio pedido; la sección responde 404. |
| **¿Cómo se haría en otra tecnología?** | Flask con la misma consulta de espera. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/saleOffer.service.ts (líneas 157–164 y 172–174)
    // in_cooldown uses the database clock, the same one that saved last_price_edit.
    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT t.trade_type, t.status, t.is_active, t.estimated_price, t.listing_price, t.employee_id, a.client_email,
              t.last_price_edit > NOW() - INTERVAL ? HOUR AS in_cooldown
         FROM trades t JOIN appointments a ON a.appointment_id = t.appointment_id
        WHERE t.trade_id = ? AND a.manage_token_hash = ? FOR UPDATE`,
      [PRICE_COOLDOWN_HOURS, tradeId, hashManageToken(token)],
    );
    // ...
    const estimate = Number(trade["estimated_price"]);
    const maxPrice = Math.round(estimate * MAX_ABOVE_ESTIMATE * 100) / 100;
    if (listingPrice > maxPrice) throw new HttpError(400, `listingPrice can be at most 10% above the estimate (${maxPrice})`);
```

**Alternativa básica (Python):**

```python
from datetime import datetime, timedelta

def check_listing_price(trade, new_price):
    if trade["last_price_edit"] and trade["last_price_edit"] > datetime.now() - timedelta(hours=24):
        raise ConflictError("the listing price can only be changed once every 24 hours")
    max_price = round(trade["estimated_price"] * 1.10, 2)
    if new_price > max_price or new_price < 20000:
        raise BadRequestError(f"listingPrice must be between 20000 and {max_price}")
```

#### `checkPhoto`

> **En una frase:** acepta una foto solo si **de verdad** es JPG o PNG, y distingue "muy grande" de "no es imagen".

**Firma:** `checkPhoto(dataUrl: unknown): Photo | PhotoProblem` — `utils/photo.util.ts:18`. `PhotoProblem = "too-large" | "invalid"`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una revisión de archivos subidos por sus "números mágicos" (primeros bytes). |
| **¿Qué hace en CarWeb?** | Evita que alguien suba un ejecutable o un HTML renombrado como `.jpg`. Una foto de más de 5 MB da 413 y una falsa da 400. |
| **¿Cómo funciona?** | 1. Exige `data:image/(jpeg\|jpg\|png);base64,...`. <br>2. Decodifica a `Buffer`; vacío → `invalid`, más de 5 MB → `too-large`. <br>3. JPG empieza con `FF D8 FF`; PNG con `89 50 4E 47`. |
| **¿Dónde y cómo se utiliza?** | `checkPhotos` en `services/saleOffer.service.ts:45`; `savePhotos` guarda con `randomUUID()` (`photo.util.ts:37`) y `deletePhotos` borra (`photo.util.ts:49`). |
| **¿Qué pasa si se borra?** | Cualquier archivo se guardaría en `uploads/cars` (riesgo de seguridad silencioso). |
| **¿Cómo se haría en otra tecnología?** | En Python, leyendo los primeros bytes del archivo. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/utils/photo.util.ts (líneas 21–32)
    const match = /^data:image\/(jpeg|jpg|png);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) return "invalid";

    const buffer = Buffer.from(match[2]!, "base64");
    if (buffer.length === 0) return "invalid";
    if (buffer.length > MAX_PHOTO_BYTES) return "too-large";

    const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    if (isJpg) return { buffer, extension: "jpg" };
    if (isPng) return { buffer, extension: "png" };
    return "invalid";
```

**Alternativa básica (Python):**

```python
MAX_BYTES = 5 * 1024 * 1024

def check_photo(data: bytes):
    if not data:
        return "invalid"
    if len(data) > MAX_BYTES:
        return "too-large"
    if data[:3] == b"\xff\xd8\xff":
        return data, "jpg"
    if data[:4] == b"\x89PNG":
        return data, "png"
    return "invalid"
```

#### `withTransaction`

> **En una frase:** envuelve cualquier trabajo en una transacción y se encarga de `COMMIT`, `ROLLBACK` y `release`.

**Firma:** `withTransaction<T>(work: (conn: PoolConnection) => Promise<T>): Promise<T>` — `utils/transaction.ts:8`. Usa el `pool` compartido de `conf/dbConnection.ts`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una función de orden superior: recibe otra función (`work`) y la ejecuta dentro de una transacción. |
| **¿Qué hace en CarWeb?** | Es la **única** forma de abrir una transacción en el backend: ningún servicio repite a mano `getConnection / beginTransaction / commit / rollback / release`. |
| **¿Cómo funciona?** | Si `work` termina, hace `commit` y devuelve su resultado; si lanza, hace `rollback` y vuelve a lanzar el error; en `finally` siempre libera la conexión. |
| **¿Dónde y cómo se utiliza?** | `appointment.service.ts` (crear, decidir, modificar, cancelar), `purchaseRequest.service.ts:57`, `saleOffer.service.ts:64` y `156`, `testDrive.service.ts:9`, `sparePart.service.ts:52`, `trade.service.ts:283` y `327`, `contract.service.ts:239` y todas las acciones de `tradeClosing.service.ts`. |
| **¿Qué pasa si se borra?** | No compila casi ningún servicio. Si se olvidara el `release`, el *pool* de 10 conexiones se agotaría y el backend se colgaría. |
| **¿Cómo se haría en otra tecnología?** | Con `with conexión:` en Python, que hace lo mismo. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/utils/transaction.ts (líneas 8–21)
export async function withTransaction<T>(work: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
```

**Alternativa básica (Python):**

```python
from contextlib import contextmanager
@contextmanager
def transaction(pool):
    conn = pool.get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
```

#### `sendMail` y `logEvent`

> **En una frase:** `logEvent` escribe una línea JSON en la consola; `sendMail` "manda" un correo, que hoy solo es una de esas líneas.

**Firmas:** `logEvent(event: string, fields = {}): void` — `utils/logger.ts:22`; `sendMail(message: { to, subject, text }): void` — `logger.ts:36`; `maskEmail(email)` — `logger.ts:27` (no se exporta).

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El registro de eventos de CarWeb y el punto único por donde saldrían los correos. |
| **¿Qué hace en CarWeb?** | **No hay servidor de correo**: `sendMail` solo escribe `mail.sent` con el destinatario enmascarado (`s***@example.com`) y el asunto. `logEvent` deja constancia de cada operación importante con la fecha de Ciudad de México. |
| **¿Cómo funciona?** | `logEvent` hace `console.log(JSON.stringify({ event, date, ...fields }))`. La regla es guardar solo ids, fechas y montos (el Flujo 6 también escribe el motivo o los comentarios; ver sección 9). `sendMail` se llama siempre **después** del `COMMIT`. Para usar SMTP real bastaría cambiar el cuerpo de `sendMail` (por ejemplo con `nodemailer`), sin tocar los servicios. |
| **¿Dónde y cómo se utiliza?** | `pricing.service.ts:32` (aviso de precio faltante), `purchaseRequest.service.ts:137` y `153`, `saleOffer.service.ts:122` y `137`, `trade.service.ts:297`, `302`, `351` y `356`, y las acciones de `tradeClosing.service.ts` (registrar, aprobar, rechazar, devolver y cancelar). |
| **¿Qué pasa si se borra?** | No compilan esos servicios. Si se llamara antes del `COMMIT`, el cliente podría recibir un correo de una solicitud que luego se deshizo. |
| **¿Cómo se haría en otra tecnología?** | Con `nodemailer` en Node o `smtplib` en Python dentro de un hilo. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/utils/logger.ts (líneas 22–38)
export function logEvent(event: string, fields: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ event, date: localDateTime(), ...fields }));
}

/** "sofia.mendez@example.com" -> "s***@example.com" (logs never show the full address). */
function maskEmail(email: string): string {
  const [user = "", domain = ""] = email.split("@");
  return `${user.slice(0, 1)}***@${domain}`;
}
// ...
export function sendMail(message: { to: string; subject: string; text: string }): void {
  logEvent("mail.sent", { to: maskEmail(message.to), subject: message.subject });
}
```

**Alternativa básica (Python):**

```python
import smtplib, threading
from email.message import EmailMessage

def send_mail(to, subject, text):
    def send():
        msg = EmailMessage()
        msg["To"], msg["Subject"] = to, subject
        msg.set_content(text)
        with smtplib.SMTP("localhost") as smtp:
            smtp.send_message(msg)
    threading.Thread(target=send, daemon=True).start()
```

**Funciones auxiliares de compra-venta:**

| Nombre | Archivo | Qué hace |
| --- | --- | --- |
| `quoteCar(carId, paymentMethod, conn?)` | `services/pricing.service.ts:57` | Cotiza un auto `Available`; avisa a gerentes si no hay precio. |
| `estimateOffer(car)` | `pricing.service.ts:79` | Estima el auto de un cliente con el promedio de autos iguales (misma marca, modelo y año). |
| `saveBreakdown(conn, tradeId, breakdown)` | `pricing.service.ts:91` | Guarda o reemplaza el desglose (`ON DUPLICATE KEY UPDATE`). |
| `notifyMissingPrice(car)` | `pricing.service.ts:21` | Correo y notificación a gerentes, máximo una vez cada 24 h por auto. |
| `freeSlots(carId)` | `services/purchaseRequest.service.ts:36` | Horarios libres de 30 min dentro de las 72 h. |
| `estimateSale(car)` | `services/saleOffer.service.ts:37` | La estimación de venta con su etiqueta "Estimated – subject to inspection". |
| `countActiveTrades(email)` | `services/trade.service.ts:131` | Cuántas operaciones activas tiene un cliente (límite de 3). |
| `pickEmployee(conn)` | `trade.service.ts:143` | Empleado con menos operaciones activas. |
| `insertTrade(conn, t, documents)` | `trade.service.ts:194` | `trade_date` y `reserved_until` salen del mismo `NOW()`, así el CHECK de 72 h siempre se cumple; crea los documentos requeridos. |
| `lockTrade(conn, tradeId)` | `trade.service.ts:171` | Lee la operación con `FOR UPDATE`; 404 si no existe. |
| `getCustomerRequest` / `cancelCustomerRequest` | `trade.service.ts:254`, `279` | Vista del cliente (sin datos de contacto del personal) y cancelación. La vista del personal es `getTradeReview` (ver 8.10). |
| `savedBreakdown(details)` | `trade.service.ts:108` | Rearma el desglose guardado (solo totales) con la misma forma que la cotización. |
| `createManageToken()`, `hashManageToken(token)`, `manageLink(id, token)` | `utils/manageToken.ts:12`, `4`, `18` | Token aleatorio, su hash y el enlace del cliente. |
| `isDuplicateEntry(error, key?)` | `utils/transaction.ts:24` | Reconoce el error `ER_DUP_ENTRY` de una UNIQUE. |
| `purchaseRequestRules`, `estimateRules`, `saleOfferRules`, `listingPriceRules` | `validators/trade.validators.ts:14-33` | Validan los cuerpos públicos del Flujo 4. Los campos extra se ignoran: el controlador solo lee `matchedData`. |

### 8.6 Pruebas de manejo

#### `scheduleTestDrive` (detección de traslapes)

> **En una frase:** agenda la prueba solo si el auto está libre en ese horario.

**Firma:** `scheduleTestDrive(input: NewTestDrive): Promise<TestDrive>` — `services/testDrive.service.ts:8`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una operación "revisar y luego insertar" hecha atómica con una transacción y un bloqueo. |
| **¿Qué hace en CarWeb?** | Impide dos pruebas traslapadas del mismo auto. |
| **¿Cómo funciona?** | 1. `SELECT car_id ... FOR UPDATE` serializa por auto (404 si no existe). <br>2. Revisa empleado, cita, tipo `Test drive` y prueba previa (404 o 409). <br>3. Traslape: `schedule_start < finNuevo AND schedule_end > inicioNuevo`; si hay, 409 con el horario ocupado. <br>4. Si no hay, `INSERT`. |
| **¿Dónde y cómo se utiliza?** | `POST /test-drives` (`routes/testDrive.routes.ts`, todo con `staffOnly`) → `controllers/testDrive.controller.ts:7`; pantalla `employee-test-drives`. |
| **¿Qué pasa si se borra?** | `POST /test-drives` no compila. Sin el `FOR UPDATE`, dos empleados podrían agendar el mismo auto a la vez. |
| **¿Cómo se haría en otra tecnología?** | Python + `sqlite3` con `BEGIN IMMEDIATE` y la misma condición. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/testDrive.service.ts (líneas 29–40)
    // Two ranges overlap when each one starts before the other ends (touching ranges are allowed).
    const [overlaps] = await conn.query<RowDataPacket[]>(
      `SELECT ${sqlDate("schedule_start", "schedule_start")}, ${sqlDate("schedule_end", "schedule_end")}
         FROM test_drives
        WHERE car_id = ? AND schedule_start < ? AND schedule_end > ?
        ORDER BY schedule_start LIMIT 1`,
      [input.carId, input.scheduleEnd, input.scheduleStart],
    );
    const overlap = overlaps[0];
    if (overlap) {
      throw new HttpError(409, `The car already has a test drive from ${overlap["schedule_start"]} to ${overlap["schedule_end"]}`);
    }
```

**Alternativa básica (Python):**

```python
def schedule_if_free(db, car_id, start, end, appointment_id, employee_id):
    db.execute("BEGIN IMMEDIATE")  # una solicitud a la vez
    try:
        overlap = db.execute("SELECT 1 FROM test_drives WHERE car_id = ? AND schedule_start < ? "
                             "AND schedule_end > ?", (car_id, end, start)).fetchone()
        if overlap:
            db.rollback(); return {"ok": False, "reason": "overlap"}
        db.execute("INSERT INTO test_drives (appointment_id, employee_id, car_id, schedule_start, schedule_end)"
                   " VALUES (?, ?, ?, ?, ?)", (appointment_id, employee_id, car_id, start, end))
        db.commit(); return {"ok": True}
    except Exception:
        db.rollback(); raise
```

| Función auxiliar | Archivo | Qué hace |
| --- | --- | --- |
| `scheduleTestDriveRules` | `validators/testDrive.validators.ts:4` | Ids positivos, fechas reales, fin > inicio. |
| `listPendingTestDriveAppointments()` | `services/testDrive.service.ts:51` | Citas `Test drive` desde hoy sin prueba (`NOT EXISTS`). |
| `listUpcomingTestDrives()` | `testDrive.service.ts:73` | Pruebas con `schedule_end >= NOW()`. |
| `addMinutes(value, minutes)` | `frontend/src/app/utils/datetime.ts:43` | Suma minutos a un valor `datetime-local` (la pantalla propone 45). |

### 8.7 Refacciones y movimientos

#### `createStockMovement`

> **En una frase:** registra una entrada o salida de una refacción y cambia su estado de almacén.

**Firma:** `createStockMovement(sparePartId, staffId, staffRole: "Employee" | "Manager", data: NewStockMovement)` — `services/sparePart.service.ts:51`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una transacción que escribe en la bitácora `stock_movements` y actualiza `spare_parts`. |
| **¿Qué hace en CarWeb?** | Implementa parte de US-22 para refacciones. Funciona para el Gerente; si lo intenta un Empleado, la llave compuesta de la base lo rechaza y la API responde 500. |
| **¿Cómo funciona?** | 1. `SELECT inventory_status ... FOR UPDATE` (404 si no existe). <br>2. Una entrada exige `Out of stock`; una salida, `In stock`; si no, 409. <br>3. `INSERT` del movimiento. <br>4. `UPDATE` del estado. <br>5. `COMMIT` (lo hace `withTransaction`). |
| **¿Dónde y cómo se utiliza?** | `POST /spare-parts/:id/stock-movements` (`routes/sparePart.routes.ts:11`) → `controllers/sparePart.controller.ts:16`, que toma `staffId` y rol del token, nunca del cuerpo; pantalla `spare-part-detail` (`recordMovement`). |
| **¿Qué pasa si se borra?** | No compila el controlador. Tampoco se podrían registrar entradas ni salidas de refacciones desde la pantalla. |
| **¿Cómo se haría en otra tecnología?** | Python con `with db:`, que hace `commit` o `rollback`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/sparePart.service.ts (líneas 53–67)
    const [parts] = await conn.query<RowDataPacket[]>("SELECT inventory_status FROM spare_parts WHERE part_id = ? FOR UPDATE", [sparePartId]);
    const part = parts[0];
    if (!part) throw new HttpError(404, "Spare part not found");
    if (part["inventory_status"] !== (data.movementType === "In" ? "Out of stock" : "In stock")) {
      throw new HttpError(409, "The spare part stock already has this status");
    }
    const [result] = await conn.execute<ResultSetHeader>(
      `INSERT INTO stock_movements (car_id, spare_part_id, manager_id, manager_role, movement_type, reason)
       VALUES (NULL, ?, ?, ?, ?, ?)`,
      [sparePartId, staffId, staffRole, data.movementType, data.reason],
    );
    await conn.execute("UPDATE spare_parts SET inventory_status = ? WHERE part_id = ?", [
      data.movementType === "In" ? "In stock" : "Out of stock",
      sparePartId,
    ]);
```

**Alternativa básica (Python, con las columnas del esquema):**

```python
def create_stock_movement(db, part_id, manager_id, movement_type, reason):
    with db:
        (status,) = db.execute("SELECT inventory_status FROM spare_parts WHERE part_id = ?",
                               (part_id,)).fetchone()
        expected = "Out of stock" if movement_type == "In" else "In stock"
        if status != expected:
            raise ConflictError("The spare part stock already has this status")
        db.execute("INSERT INTO stock_movements (spare_part_id, manager_id, movement_type, reason) "
                   "VALUES (?, ?, ?, ?)", (part_id, manager_id, movement_type, reason))
        new_status = "In stock" if movement_type == "In" else "Out of stock"
        db.execute("UPDATE spare_parts SET inventory_status = ? WHERE part_id = ?", (new_status, part_id))
```

| Función auxiliar | Archivo | Qué hace |
| --- | --- | --- |
| `listSpareParts(page, search?)` | `services/sparePart.service.ts:20` | Página + total, con búsqueda escapada (no filtra por estado). |
| `getSparePart(id)` / `createSparePart(data)` | `sparePart.service.ts:32`, `38` | Detalle; alta revisando que exista el auto. |
| `createSparePartRules`, `stockMovementRules` | `validators/sparePart.validators.ts:8`, `15` | Marca, modelo, precio, auto; tipo `In`/`Out` y motivo válido. |

### 8.8 Tareas programadas

#### `startReservationExpiryJob` y `releaseExpiredReservations`

> **En una frase:** cada 5 minutos, cancela las reservas de compra de más de 72 horas, libera el auto y cancela su cita.

**Firmas:** `startReservationExpiryJob(): void` — `jobs/reservationExpiry.job.ts:10`; `releaseExpiredReservations(): Promise<number[]>` — `services/trade.service.ts:318`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una tarea programada dentro del proceso de Node.js, hecha con `setInterval` (no hay `node-cron` ni evento de MySQL). |
| **¿Qué hace en CarWeb?** | Hace cumplir la regla de 72 horas de la solicitud de compra (US-09, D4). |
| **¿Cómo funciona?** | 1. Corre una vez al arrancar y luego cada 5 min; no arranca con `NODE_ENV=test` (`app.ts:17`). <br>2. La bandera `running` evita dos ejecuciones encimadas. <br>3. Busca compras activas `In progress` con `reserved_until < NOW()` cuya cita no esté `Completed`. <br>4. Cada una se libera en **su propia** `withTransaction`: vuelve a leerla con `FOR UPDATE`, la marca `Cancelled`, libera el auto (y la refacción, si hubiera) y cancela la cita con el motivo "Reservation expired (72 h)". <br>5. Después de cada `COMMIT`, correos y log. <br>6. `.unref()` hace que la tarea no impida cerrar el proceso. |
| **¿Dónde y cómo se utiliza?** | Se arranca en `src/app.ts:17`. Ya no tiene pruebas automáticas (se quitaron en la limpieza); se revisa a mano con una reserva vencida. |
| **¿Qué pasa si se borra?** | Nada truena, pero los autos apartados quedarían `Reserved` para siempre y nunca regresarían al catálogo (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | Con `setInterval`, un cron del sistema operativo o `APScheduler` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/trade.service.ts (líneas 327–344)
    const row = await withTransaction(async (conn) => {
      // Locks the row and checks again: another run (or the customer) may have changed it meanwhile.
      const [rows] = await conn.execute<RowDataPacket[]>(
        // ... SELECT ... WHERE t.trade_id = ? AND ${expired} FOR UPDATE
      );
      const r = rows[0];
      if (!r) return null;
      await conn.execute("UPDATE trades SET status = 'Cancelled', is_active = FALSE WHERE trade_id = ?", [r["trade_id"]]);
      if (r["car_id"] !== null) await conn.execute("UPDATE cars SET status = 'Available' WHERE car_id = ? AND status = 'Reserved'", [r["car_id"]]);
      // ... lo mismo con la refacción
      await cancelActiveAppointment(conn, Number(r["appointment_id"]), "Reservation expired (72 h)");
      return r;
    });
```

**Alternativa básica (cron del sistema operativo):**

```bash
# crontab -e : cada 5 minutos
*/5 * * * * mysql carweb -e "UPDATE trades t JOIN cars c ON c.car_id = t.car_id \
  SET t.is_active = FALSE, t.status = 'Cancelled', c.status = 'Available' \
  WHERE t.trade_type = 'Purchase' AND t.is_active = TRUE AND t.status = 'In progress' \
    AND t.reserved_until < NOW() AND c.status = 'Reserved';"
```

### 8.9 Frontend: sesión, páginas principales y utilidades

#### `AuthService` y `authInterceptor`

> **En una frase:** guarda quién inició sesión y su token, avisa a toda la app y pega el token en cada petición.

**Firmas:** `login(credentials: LoginRequest): Observable<LoginResponse>` — `services/auth.service.ts:29`; `logout(): void` — `37`; *signal* privado `session` — `20`; *computeds* `user`, `token`, `isManager`, `isEmployee` — `22-27`; `authInterceptor` — `58`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un servicio *singleton* de Angular que maneja la sesión del personal, más el interceptor HTTP que la usa. |
| **¿Qué hace en CarWeb?** | Lo usan el login, los *guards*, los encabezados (nombre y "Log out") y, a través del interceptor, todas las llamadas a la API. |
| **¿Cómo funciona?** | La sesión es **un solo** *signal* `{ user, token }`, guardado en `sessionStorage` bajo la clave `carweb.session`; los demás valores son `computed` que se derivan de él. Al crearse, `restore()` la lee (solo en el navegador; en SSR no existe `sessionStorage`). `login` la guarda con `tap`; `logout` llama `save(null)`. `authInterceptor` (registrado en `app.config.ts:17`) agrega `Authorization: Bearer <token>` si hay sesión. `sessionStorage` se borra al cerrar la pestaña. |
| **¿Dónde y cómo se utiliza?** | `guards/role.guard.ts` (`employeeGuard`, `managerGuard`), `pages/login/`, `components/portal-header/`, `components/site-header/` y `app.config.ts`. |
| **¿Qué pasa si se borra?** | No compilan *guards*, login ni `app.config.ts`. Sin el interceptor, todas las rutas del personal responderían 401. |
| **¿Cómo se haría en otra tecnología?** | Un módulo JavaScript con `saveSession` y `clearSession` sobre `sessionStorage`, y un `fetch` envuelto que agregue la cabecera. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/services/auth.service.ts (líneas 37–46 y 58–62)
  logout(): void {
    this.save(null);
  }

  private save(session: Session | null): void {
    this.session.set(session);
    if (!this.isBrowser) return;
    if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(SESSION_KEY);
  }
  // ...
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = inject(AuthService).token();
  return next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req);
};
```

**Alternativa básica (JavaScript):**

```js
export function saveSession(user, token) {
  sessionStorage.setItem('carweb.session', JSON.stringify({ user, token }));
}
export function clearSession() {
  sessionStorage.removeItem('carweb.session');
}
export const session = () => JSON.parse(sessionStorage.getItem('carweb.session') ?? 'null');
export const api = (url, options = {}) =>
  fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${session()?.token}` } });
```

#### `CarDetailComponent.submitAppointment`

> **En una frase:** envía la cita del modal y muestra al cliente su enlace para administrarla.

**Firma:** `protected submitAppointment(data: CreateAppointment): void` — `pages/car-detail/car-detail.component.ts:82`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El manejador del evento `submitted` de `AppointmentModalComponent`. |
| **¿Qué hace en CarWeb?** | Une la cita con el auto que se está viendo y, al tener éxito, crea el enlace `/appointments/:id/manage?token=...` con `manageLink`. Como no hay correo, **este enlace en pantalla es la única forma** de que el cliente guarde su token. |
| **¿Cómo funciona?** | Ignora clics repetidos con `appointmentSubmitting`. Llama al servicio; `finalize` apaga el indicador; en error, `apiErrorText` arma el mensaje. |
| **¿Dónde y cómo se utiliza?** | Plantilla `car-detail.component.html` (modal y enlace). |
| **¿Qué pasa si se borra?** | El modal se cierra sin hacer nada; no se agendan citas desde el detalle. |
| **¿Cómo se haría en otra tecnología?** | Un `fetch` POST en el `submit` del formulario. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/pages/car-detail/car-detail.component.ts (líneas 89–103)
  this.appointmentService.createAppointment({
    ...data,
    carId: currentCar.id
  })
  .pipe(
    finalize(() => this.appointmentSubmitting.set(false))
  )
  .subscribe({
    next: (response) => {
      this.appointmentMessage.set(
        `Your appointment request was created successfully. Reference: ${response.data.appointmentId}`
      );
      this.appointmentLink.set(manageLink(response.data.appointmentId, response.data.manageToken));
      this.closeModal();
    },
```

**Alternativa básica (JavaScript):**

```js
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = { ...Object.fromEntries(new FormData(form)), carId };
  const res = await fetch('/api/v1/appointments', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const { data } = await res.json();
  link.href = `/appointments/${data.appointmentId}/manage?token=${data.manageToken}`;
});
```

#### `SellMyCarComponent` (asistente de 3 pasos)

> **En una frase:** guía al cliente para agendar la evaluación, obtener la estimación y enviar su oferta.

**Firmas:** `bookEvaluation(event)` — `pages/sell-my-car/sell-my-car.component.ts:131`; `getEstimate(event)` — `166`; `pickPhotos(input: HTMLInputElement): Promise<void>` — `182`; `submitOffer()` — `198`; función del módulo `checkPhotos(files): string | null` — `34`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | La página más compleja del lado del cliente. |
| **¿Qué hace en CarWeb?** | Implementa US-11 en el navegador. Guarda `appointment` y `token` en la URL para no perderlos al recargar. |
| **¿Cómo funciona?** | Si el formulario del auto cambia, borra la estimación y la aceptación (`124-129`), porque la estimación solo vale para esos datos. `canSubmit` exige estimación, VIN válido, ≥ 3 fotos y aceptación (`114-116`). |
| **¿Dónde y cómo se utiliza?** | Ruta `/sell-my-car`; también se abre con `?appointment=&token=` desde un enlace. |
| **¿Qué pasa si se borra?** | `ng build` falla en `app.routes.ts`; el cliente no puede ofrecer su auto. |
| **¿Cómo se haría en otra tecnología?** | Tres formularios HTML que se muestran uno tras otro. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/pages/sell-my-car/sell-my-car.component.ts (líneas 34–41 y 124–129)
function checkPhotos(files: { type: string; size: number }[]): string | null {
  if (files.length < MIN_PHOTOS || files.length > MAX_PHOTOS) {
    return `Choose between ${MIN_PHOTOS} and ${MAX_PHOTOS} photos.`;
  }
  if (files.some((f) => !PHOTO_TYPES.includes(f.type))) return 'Photos must be JPG or PNG.';
  if (files.some((f) => f.size > MAX_PHOTO_BYTES)) return 'Each photo must be 5 MB or less.';
  return null;
}
// ...
    // An estimate only holds for the data it was calculated with.
    this.carForm.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.estimate.set(null);
      this.acceptEstimate.set(false);
    });
```

**Alternativa básica (JavaScript):**

```js
function checkPhotos(files) {
  if (files.length < 3 || files.length > 10) return 'Choose between 3 and 10 photos.';
  if ([...files].some((f) => !['image/jpeg', 'image/png'].includes(f.type))) return 'Photos must be JPG or PNG.';
  if ([...files].some((f) => f.size > 5 * 1024 * 1024)) return 'Each photo must be 5 MB or less.';
  return null;
}
carForm.addEventListener('input', () => { estimate = null; acceptBox.checked = false; });
```

#### `EmployeeAppointmentsComponent`

> **En una frase:** la bandeja donde el personal decide las citas.

**Firmas:** `confirm(appointment)` — `pages/employee-appointments/employee-appointments.component.ts:83`; `open(kind, appointment)` — `91`; `submitAction(event)` — `102`; `private run(appointment, request, success)` — `135`; *computeds* `visible` y `counts` — `43`, `59`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | La página `/employee/appointments` (US-13). |
| **¿Qué hace en CarWeb?** | Muestra pestañas `Pending`, `Confirmed` y `All` con contadores, búsqueda local y acciones confirmar, rechazar, cancelar y reprogramar. |
| **¿Cómo funciona?** | `rxResource` carga todas las citas una vez; `visible` filtra y ordena en el navegador. Rechazar y cancelar piden motivo antes de enviar; reprogramar revisa horario de atención. `busyId` evita dos acciones a la vez; tras cada éxito, `list.reload()`. |
| **¿Dónde y cómo se utiliza?** | Ruta con `employeeGuard`; enlazada desde los portales del empleado y del gerente. |
| **¿Qué pasa si se borra?** | El personal no puede confirmar citas desde la interfaz (solo llamando a la API a mano, por ejemplo con `curl`). |
| **¿Cómo se haría en otra tecnología?** | Una tabla HTML que se rellena con `fetch` y botones con `addEventListener`. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/pages/employee-appointments/employee-appointments.component.ts (líneas 43–57)
  protected readonly visible = computed(() => {
    const filter = this.filter();
    const query = this.search().trim().toLowerCase();
    const rows = (this.list.value() ?? []).filter((a) => filter === 'All' || a.status === filter);
    const filtered = query
      ? rows.filter((a) =>
          [a.clientName, a.clientEmail, a.clientPhone, a.car ?? '', String(a.appointmentId)]
            .some((value) => value.toLowerCase().includes(query)),
        )
      : rows;
    // Pending and confirmed: the closest first. All: as the API sends them (newest first).
    return filter === 'All'
      ? filtered
      : [...filtered].sort((a, b) => a.appointmentDatetime.localeCompare(b.appointmentDatetime));
  });
```

**Alternativa básica (JavaScript):**

```js
function visible(list, filter, query) {
  const q = query.trim().toLowerCase();
  return list
    .filter((a) => filter === 'All' || a.status === filter)
    .filter((a) => !q || [a.clientName, a.clientEmail, String(a.appointmentId)]
      .some((v) => v.toLowerCase().includes(q)))
    .sort((a, b) => (filter === 'All' ? 0 : a.appointmentDatetime.localeCompare(b.appointmentDatetime)));
}
```

**Otras piezas del frontend (tabla corta):**

| Nombre | Archivo | Qué hace |
| --- | --- | --- |
| `ManageAppointmentComponent` | `pages/manage-appointment/manage-appointment.component.ts:36` | Página del cliente: ver, mover, cancelar, cambiar precio pedido y ver o cancelar su solicitud (con un paso de confirmación); `send` (`152`) centraliza las peticiones. |
| `BuyCarComponent` | `pages/buy-car/buy-car.component.ts:33` | Solicitud de compra: pide el desglose al cambiar la forma de pago, muestra horarios de las próximas 72 h y nunca envía precio; un 409 muestra "This car was just reserved by someone else." |
| `PriceBreakdownComponent` | `components/price-breakdown/price-breakdown.component.ts:14` | Tabla del desglose con signos y la etiqueta "Estimated – subject to inspection"; solo muestra lo que calculó la API. |
| `TradeService` (frontend) | `services/trade.service.ts:22` | Todas las llamadas de compra-venta: horarios y solicitud de compra (`84`, `91`), estimación y oferta de venta (`96`, `100`), precio pedido (`105`) y las acciones del Flujo 6 (`26-77`). |
| `AppointmentService.getRequest` / `cancelRequest` | `services/appointment.service.ts:79`, `86` | Ver o cancelar la solicitud del cliente con su token. |
| `ManagerInventoryComponent.saveCar` / `savePrice` / `remove` | `pages/manager-inventory/manager-inventory.component.ts:155`, `196`, `208` | Alta y edición, precio y baja lógica. |
| `StaffManagementComponent` | `pages/staff-management/staff-management.component.ts:15` | CRUD de personal con `window.confirm` antes de borrar. |
| `EmployeeProfileComponent` | `pages/employee-profile/employee-profile.component.ts:16` | Edita el perfil propio. |
| `ManagerTableComponent` | `pages/manager-table/manager-table.component.ts:15` | Tabla genérica; `switchMap` cambia de tabla al cambiar la URL. |
| `SparePartDetailComponent.recordMovement` | `pages/spare-part-detail/spare-part-detail.component.ts:70` | Registra entrada o salida (propone la contraria al estado actual). |
| `SparePartsComponent.registerSparePart` | `pages/spare-parts/spare-parts.component.ts:51` | Alta de refacción. |
| `EmployeeTestDrivesComponent.submit` | `pages/employee-test-drives/employee-test-drives.component.ts:61` | Agenda la prueba con el usuario en sesión como acompañante. |
| `AppointmentModalComponent.submitAppointment` | `components/appointment-modal/appointment-modal.component.ts:77` | Valida fecha futura, ≤ 30 días y horario; emite `submitted`. |
| `SiteHeaderComponent.onSearch(term)` | `components/site-header/site-header.component.ts:21` | Busca en autos o refacciones según la página actual. |
| `SearchBarComponent.submit(event)` | `components/search-bar/search-bar.component.ts:16` | Emite el término sin espacios; ignora búsquedas vacías. |
| `PortalHeaderComponent.logout()` | `components/portal-header/portal-header.component.ts:23` | Cierra sesión y va a `/login`. |
| `QuickAccessSidebarComponent` | `components/quick-access-sidebar/quick-access-sidebar.component.ts:25` | Menú lateral accesible (cierra con Escape y regresa el foco). |
| `CarCardComponent`, `ButtonComponent`, `SiteFooterComponent` | `components/` | Componentes de presentación. |
| `ImgFallbackDirective` | `directives/img-fallback.directive.ts:10` | Cambia una foto rota por `car-placeholder.svg` sin ciclo infinito. |
| `apiErrorText(error, fallback)` | `utils/http-error.ts:4` | Lee `{ message }` del backend; mensajes propios para 0 (sin conexión) y 413. |
| `pillClass(status)` | `utils/http-error.ts:15` | `"In progress"` → `ws-pill ws-pill--in-progress`. |
| `sqlToDate`, `sqlToInput`, `inputToSql`, `dateToInput`, `daysFromNow`, `isBusinessHours`, `addMinutes` | `utils/datetime.ts:6-43` | Conversión de fechas locales y horario de atención. |
| `manageLink(id, token)` | `services/appointment.service.ts:92` | Arma la ruta y el *query* del enlace del cliente. |

### 8.10 Cierre de la operación (Flujo 6)

#### `assertTransition` (máquina de estados)

> **En una frase:** revisa en una tabla si un cambio de estado es válido; si no, lanza un error 409.

**Firma:** `assertTransition(kind: "trade" | "car", from: string, to: string): void` — `services/tradeStateMachine.ts:23`. La tabla `TRANSITIONS` está en `tradeStateMachine.ts:7-20`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una **máquina de estados**: una tabla con los estados y los cambios permitidos. Es una función pura: no usa la base ni el reloj. |
| **¿Qué hace en CarWeb?** | Evita saltarse pasos, como aprobar una operación que nadie registró o vender un auto que no estaba apartado (D1). |
| **¿Cómo funciona?** | Busca `TRANSITIONS[kind][from]` y revisa si incluye `to`. Un estado que no aparece como origen (`Completed`, `Rejected`, `Cancelled`) es final. Si el cambio no es válido, lanza `HttpError(409, "A trade with status X cannot change to Y.")`. |
| **¿Dónde y cómo se utiliza?** | `services/tradeClosing.service.ts:110` (`restoreCar`), `201` (registrar), `251` y `274` (aprobar), `307` (rechazar), `332` (devolver) y `350` (cancelar). Lo prueba `tests/tradeStateMachine.test.ts` (2). |
| **¿Qué pasa si se borra?** | Falla el `import` y el backend no arranca. Si solo se quitaran las llamadas, los `UPDATE` condicionales aún frenarían los cambios de la operación. En el auto, en cambio, se aceptaría cualquier estado de origen: por ejemplo, vender uno que nunca se apartó. |
| **¿Cómo se haría en otra tecnología?** | Con un diccionario en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/tradeStateMachine.ts (líneas 7–25)
const TRANSITIONS: Record<"trade" | "car", Record<string, readonly string[]>> = {
  trade: {
    // register, cancel (staff), reject (flow 5: fake document or stolen car)
    "In progress": ["Pending approval", "Cancelled", "Rejected"],
    // return to the employee, approve, reject
    "Pending approval": ["In progress", "Completed", "Rejected"],
  },
  car: {
    // Purchase approved; Purchase rejected or cancelled
    Reserved: ["Sold", "Available"],
    // Sale approved: for sale, or only good for spare parts
    "Pending evaluation": ["Available", "Spare parts"],
  },
};

/** Throws a 409 when the change is not in the table above. */
export function assertTransition(kind: "trade" | "car", from: string, to: string): void {
  if (!TRANSITIONS[kind][from]?.includes(to)) throw new HttpError(409, `A ${kind} with status ${from} cannot change to ${to}.`);
}
```

**Alternativa básica (Python):**

```python
TRANSITIONS = {
    "In progress": {"Pending approval", "Cancelled", "Rejected"},
    "Pending approval": {"In progress", "Completed", "Rejected"},
}

def assert_transition(current, new):
    if new not in TRANSITIONS.get(current, set()):
        raise ValueError(f"{current} cannot change to {new}")
```

#### `nextNumber` (números consecutivos)

> **En una frase:** entrega el siguiente número de contrato o recibo, sin repetirlo aunque lleguen dos peticiones a la vez.

**Firma:** `nextNumber(conn: PoolConnection, counter: "contract" | "receipt"): Promise<string>` — `services/contract.service.ts:33`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un contador guardado en la tabla `document_counters`, con una fila por tipo de documento y año. |
| **¿Qué hace en CarWeb?** | Genera `CT-2026-0003` y `RC-2026-0003`. Cada año empieza en `0001`; el año es el de Ciudad de México (sale de `localDateTime()`). |
| **¿Cómo funciona?** | 1. Crea la fila del año si no existe (`ON DUPLICATE KEY UPDATE`). <br>2. Suma 1 con `LAST_INSERT_ID(last_number + 1)`, que guarda el valor para **esta conexión**. <br>3. Lo lee con `SELECT LAST_INSERT_ID()`. <br>La fila queda bloqueada hasta el `COMMIT` o `ROLLBACK`; con `ROLLBACK`, el número se recupera. |
| **¿Dónde y cómo se utiliza?** | `generateContract` (`contract.service.ts:187`) y `approveTrade` (`tradeClosing.service.ts:283`). La columna se llama `last_number` porque `LAST_VALUE` es palabra reservada en MySQL 8. |
| **¿Qué pasa si se borra?** | Falla el `import` y el backend no arranca. Si se cambiara por `MAX() + 1`, dos transacciones podrían calcular el mismo número; una fallaría por la llave primaria y su usuario vería un error 500. |
| **¿Cómo se haría en otra tecnología?** | En PostgreSQL, con `INSERT ... ON CONFLICT ... RETURNING`. Una `SEQUENCE` no sirve si no se quieren huecos, porque no recupera números tras un `ROLLBACK`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/contract.service.ts (líneas 40–46)
  await conn.execute(
    "UPDATE document_counters SET last_number = LAST_INSERT_ID(last_number + 1) WHERE counter_name = ? AND counter_year = ?",
    [counter, year],
  );
  // LAST_INSERT_ID() belongs to this connection, so another transaction cannot change it.
  const [rows] = await conn.query<RowDataPacket[]>("SELECT LAST_INSERT_ID() AS value");
  return `${counter === "contract" ? "CT" : "RC"}-${year}-${String(rows[0]?.["value"]).padStart(4, "0")}`;
```

**Alternativa básica (PostgreSQL):**

```sql
INSERT INTO document_counters (counter_name, counter_year, last_number)
VALUES ('contract', 2026, 1)
ON CONFLICT (counter_name, counter_year)
DO UPDATE SET last_number = document_counters.last_number + 1
RETURNING last_number;
```

#### `generateContract`

> **En una frase:** crea el contrato dentro de la transacción de quien la llama, con una forma de descartar el PDF si algo falla.

**Firmas:** `generateContract(conn, tradeId, staffId): Promise<StagedContract>` — `services/contract.service.ts:183`; `regenerateContract(tradeId, staffId)` — `236`; `getContractPdf(tradeId)` — `268`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | La función que une tres cosas: los datos de MySQL, el número consecutivo y el archivo PDF. |
| **¿Qué hace en CarWeb?** | Valida los datos obligatorios (`contractData`, 422 si falta alguno), conserva el número o toma uno nuevo, crea el PDF y guarda la fila en `contracts` (D5: un contrato por operación). |
| **¿Cómo funciona?** | 1. Escribe el PDF en un archivo temporal, con límite de 5 segundos (`withTimeout`); si falla, 503. <br>2. Si ya había un PDF, lo renombra como respaldo. <br>3. Renombra el temporal a `CT-….pdf` y hace `INSERT` (primera vez) o `UPDATE` (regenerar). <br>4. Devuelve `keep()` y `discard()`. Quien la llamó usa `keep()` después del `COMMIT` o `discard()` si hubo error. |
| **¿Dónde y cómo se utiliza?** | `registerTrade` (`tradeClosing.service.ts:215`) y `regenerateContract` (`contract.service.ts:245`). |
| **¿Qué pasa si se borra?** | No compilan esas llamadas y no se puede registrar. Sin `discard()`, un `ROLLBACK` dejaría un PDF cuyo contrato no existe en la base (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | En Python, con un archivo temporal y `os.replace`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/contract.service.ts (líneas 204–223)
  const backup = (await exists(target)) ? `${target}.${randomUUID()}.bak` : null;
  const discard = async () => {
    await rm(temp, { force: true });
    await rm(target, { force: true });
    if (backup && (await exists(backup))) await rename(backup, target);
  };
  const pdfPath = `contracts/${contractNumber}.pdf`;
  try {
    if (backup) await rename(target, backup);
    await rename(temp, target);
    // D5: one contract per trade. Regenerating keeps the number and replaces the PDF and generated_at.
    if (existing === null) {
      await conn.execute("INSERT INTO contracts (contract_number, trade_id, generated_at, pdf_path) VALUES (?, ?, NOW(), ?)", [contractNumber, tradeId, pdfPath]);
    } else {
      await conn.execute("UPDATE contracts SET generated_at = NOW(), pdf_path = ? WHERE trade_id = ?", [pdfPath, tradeId]);
    }
  } catch (error) {
    await discard();
    throw error;
  }
```

**Alternativa básica (Python, sin respaldo del PDF anterior):**

```python
import os

def save_contract(db, trade_id, number, render):
    temp, target = f"{number}.tmp", f"{number}.pdf"
    try:
        with db:  # COMMIT, o ROLLBACK si hay un error
            render(temp)
            os.replace(temp, target)
            db.execute("INSERT INTO contracts VALUES (?, ?)", (number, trade_id))
    except Exception:
        for path in (temp, target):
            if os.path.exists(path):
                os.remove(path)
        raise
```

#### `registerTrade` y `approveTrade`

> **En una frase:** cierran una operación en dos pasos, el registro del personal y la aprobación del gerente; cada uno es todo o nada.

**Firmas:** `registerTrade(tradeId, staffId, input: RegisterInput)` — `services/tradeClosing.service.ts:195`; `approveTrade(tradeId, managerId, salePrice: number | null)` — `248`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Las funciones principales del Flujo 6. Coordinan la máquina de estados, el contrato, los números, los correos y el log. |
| **¿Qué hace en CarWeb?** | `registerTrade` pasa la operación a `Pending approval` con su contrato; si el precio no es el calculado, marca `price_override` (D3). `approveTrade` la pasa a `Completed`, actualiza el auto según quién compra (D7) y crea el movimiento y el recibo. |
| **¿Cómo funciona?** | Siguen el mismo orden: `lockTrade` (`FOR UPDATE`), `assertTransition`, revisar las reglas (409 con la lista `missing` completa), `updateStatus` condicional, `COMMIT` y, al final, correos y log. El pago se captura al registrar, no al aprobar. |
| **¿Dónde y cómo se utiliza?** | `controllers/trade.controller.ts:56` y `75`; el id del usuario sale del JWT (`req.auth.userId`), nunca del cuerpo. Rutas `POST /trades/:id/register` (`staffOnly`) y `/approve` (`managerOnly`). |
| **¿Qué pasa si se borra?** | No compila el controlador y no se puede cerrar ninguna operación. Si se quitara la transacción de `approveTrade`, un error al crear el recibo dejaría un auto vendido sin recibo. |
| **¿Cómo se haría en otra tecnología?** | Con `@Transactional` y `@Lock(PESSIMISTIC_WRITE)` en Spring Boot. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/tradeClosing.service.ts (líneas 274–285)
    assertTransition("car", carStatus, carTo);

    await updateStatus(conn, "trades", tradeId, "Pending approval", "Completed", { is_active: false, manager_id: managerId }, ["decided_at = NOW()"]);
    await updateStatus(conn, "cars", carId, carStatus, carTo, carFields);
    // stock_movements is append-only (two triggers); the composite key requires a Manager.
    await conn.execute(
      "INSERT INTO stock_movements (car_id, manager_id, manager_role, movement_type, reason) VALUES (?, ?, 'Manager', ?, ?)",
      [carId, managerId, ...movement],
    );
    const number = await nextNumber(conn, "receipt");
    await conn.execute("INSERT INTO receipts (receipt_number, trade_id, issue_date, amount) VALUES (?, ?, NOW(), ?)", [number, tradeId, trade.price]);
    return { receiptNumber: number, amount: trade.price };
```

**Alternativa básica (Spring Boot):**

```java
@Transactional
public Receipt approve(long tradeId, long managerId) {
    Trade trade = trades.findByIdForUpdate(tradeId).orElseThrow(); // PESSIMISTIC_WRITE
    trade.changeStatus(Status.COMPLETED, managerId);               // valida el cambio
    trade.getCar().setStatus(CarStatus.SOLD);
    movements.save(StockMovement.out(trade.getCar(), managerId));
    return receipts.save(new Receipt(counter.next("receipt"), trade));
}
```

#### `updateStatus` (`UPDATE` condicional)

> **En una frase:** cambia el estado de una operación o de un auto solo si todavía es el esperado.

**Firma:** `updateStatus(conn, table: "trades" | "cars", id, from, to, fields = {}, rawSets = []): Promise<void>` — `services/tradeClosing.service.ts:33` (no se exporta).

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un `UPDATE` con el estado anterior en el `WHERE`. |
| **¿Qué hace en CarWeb?** | Es la segunda defensa contra cambios simultáneos, después de `FOR UPDATE`. La misma función sirve para `trades` y para `cars`. |
| **¿Cómo funciona?** | Ejecuta `UPDATE <tabla> SET ... WHERE <id> = ? AND status = ?`. Si no cambia exactamente 1 fila, lanza un 409 ("Another user already changed this trade…") y la transacción se deshace. Los **valores** van como parámetros. Los **nombres** de tabla y columna y `rawSets` (como `decided_at = NOW()`) van directo en el SQL, pero los escribe el servicio y nunca vienen del usuario. |
| **¿Dónde y cómo se utiliza?** | En los cambios de estado de `tradeClosing.service.ts`: registrar, aprobar (operación y auto), rechazar, devolver, cancelar y `restoreCar`. |
| **¿Qué pasa si se borra?** | No compila el servicio. Si solo se quitara `AND status = ?`, el bloqueo y la máquina de estados seguirían protegiendo casi todo. Pero `rejectTrade` aceptaría operaciones `In progress`, porque esa tabla permite el cambio. |
| **¿Cómo se haría en otra tecnología?** | En Python, revisando `cursor.rowcount`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/tradeClosing.service.ts (líneas 33–42)
async function updateStatus(conn: PoolConnection, table: "trades" | "cars", id: number, from: string, to: string, fields: Record<string, unknown> = {}, rawSets: string[] = []) {
  const columns = Object.keys(fields);
  const sets = ["status = ?", ...columns.map((c) => `${c} = ?`), ...rawSets].join(", ");
  const key = table === "trades" ? "trade_id" : "car_id";
  const [result] = await conn.execute<ResultSetHeader>(
    `UPDATE ${table} SET ${sets} WHERE ${key} = ? AND status = ?`,
    [to, ...columns.map((c) => (fields[c] ?? null) as string | number | boolean | null), id, from],
  );
  if (result.affectedRows !== 1) throw new HttpError(409, table === "trades" ? STALE : "Another user already changed this car; reload the page.");
}
```

**Alternativa básica (Python + sqlite3):**

```python
cur = db.execute("UPDATE trades SET status = ? WHERE trade_id = ? AND status = ?",
                 ("Completed", trade_id, "Pending approval"))
if cur.rowcount != 1:
    raise RuntimeError("Another user already changed this trade")
```

#### `openPdf` (frontend)

> **En una frase:** abre en otra pestaña el PDF que se descargó con el token.

**Firma:** `openPdf(blob: Blob, fileName: string): void` — `frontend/src/app/services/trade.service.ts:111`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una función que convierte los bytes descargados (un `Blob`) en una URL temporal del navegador. |
| **¿Qué hace en CarWeb?** | Muestra el contrato. Un enlace normal no sirve, porque el navegador no pasaría por el interceptor, no enviaría la cabecera `Authorization` y la API respondería 401. |
| **¿Cómo funciona?** | 1. `TradeService.downloadContract` baja el PDF con `responseType: 'blob'` (el interceptor agrega el token). <br>2. `URL.createObjectURL` crea la URL y `window.open` la abre. <br>3. Si el navegador bloquea la pestaña, descarga el archivo. <br>4. A los 60 segundos libera la URL. No usa `noopener`: con esa opción, `window.open` devuelve `null` y parecería que la pestaña se bloqueó. |
| **¿Dónde y cómo se utiliza?** | `viewContract` en `TradeRegisterComponent` y en `ManagerApprovalDetailComponent`. |
| **¿Qué pasa si se borra?** | No compilan esas dos páginas. Sin `revokeObjectURL`, cada PDF abierto ocuparía memoria hasta cerrar o recargar la página. |
| **¿Cómo se haría en otra tecnología?** | Con `fetch` y `response.blob()` en JavaScript. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/services/trade.service.ts (líneas 111–122)
export function openPdf(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  // 'noopener' would make window.open return null, so it is not used: the PDF is our own blob.
  const opened = window.open(url, '_blank');
  if (!opened) {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
```

**Alternativa básica (JavaScript):**

```js
const res = await fetch(`/api/v1/trades/${id}/contract`, {
  headers: { Authorization: `Bearer ${token}` },
});
const url = URL.createObjectURL(await res.blob());
window.open(url, '_blank');
setTimeout(() => URL.revokeObjectURL(url), 60000);
```

**Otras piezas del Flujo 6:**

| Nombre | Archivo | Qué hace |
| --- | --- | --- |
| `listTrades(status, employeeId)` | `services/tradeClosing.service.ts:119` | Bandeja de operaciones (máximo 200), con filtro por estado y "solo las mías". |
| `getTradeReview(tradeId)` | `tradeClosing.service.ts:164` | Junta en una respuesta operación, requisitos, inspección, contrato y recibo. |
| `requirements(db, trade)` | `tradeClosing.service.ts:50` | Calcula los requisitos que faltan y lee el precio calculado. |
| `rejectTrade`, `returnTrade`, `cancelTrade` | `tradeClosing.service.ts:304`, `329`, `347` | Rechazar, devolver y cancelar, siempre con un texto obligatorio. |
| `lockInProgress(conn, tradeId, action)` | `tradeClosing.service.ts:96` | Bloquea la operación y exige `In progress` (para el mínimo del Flujo 5). |
| `restoreCar(conn, trade)` | `tradeClosing.service.ts:106` | Al rechazar o cancelar, libera el auto de una compra o deja fuera de inventario el de una venta. |
| `recordInspection`, `setDocumentStatus`, `completeAppointment` | `tradeClosing.service.ts:368`, `383`, `397` | Mínimo del Flujo 5; solo en operaciones `In progress`. |
| `contractData(conn, tradeId)` | `services/contract.service.ts:58` | Lee los datos del contrato; 422 con la lista de los que faltan. |
| `renderContractPdf`, `withTimeout(work, ms)` | `contract.service.ts:104`, `158` | Dibuja el PDF con pdfkit; deja de esperar tras el límite (`Promise.race`). No detiene pdfkit; por eso el archivo temporal se borra otra vez 5 segundos después. |
| `contractFile(pdfPath)` | `contract.service.ts:258` | Revisa que la ruta guardada quede dentro de la carpeta de contratos antes de leerla. |
| `registerRules`, `approveRules`, `rejectRules`, `returnRules`, `cancelTradeRules` | `validators/trade.validators.ts:44-48` | Validan los cuerpos del Flujo 6. |
| `TradeRegisterComponent` | `pages/trade-register/trade-register.component.ts:31` | Pantalla del personal. `linkedSignal` llena el formulario con los datos de la operación y permite editarlos; `run` centraliza las acciones. |
| `ManagerApprovalDetailComponent` | `pages/manager-approval-detail/manager-approval-detail.component.ts:27` | Revisión y decisión del gerente. |
| `ReasonDialogComponent` | `components/reason-dialog/reason-dialog.component.ts:14` | Pide un texto de 10 a 500 caracteres, sin contar espacios al inicio o al final (la API solo exige que no esté vacío). |
| `RequirementsChecklistComponent` | `components/requirements-checklist/requirements-checklist.component.ts:12` | Lista con ✓ y ✗, y un resumen de lo que falta. |
| `tradeErrorText(error, fallback)` | `frontend/src/app/services/trade.service.ts:125` | Convierte los errores 403, 409 y 503 en mensajes claros. |

---

## 9. Seguridad

CarWeb protege los datos (hash de contraseñas y tokens, SQL parametrizado, revisión de archivos), la red (límite de peticiones, cabeceras `helmet`, CORS limitado) y las cuentas (bloqueo tras 3 intentos). La deuda principal es que el JWT vive en `sessionStorage` y no en una cookie `httpOnly`. Esta tabla resume todo; después hay una ficha por cada control **que existe**. Las rutas son relativas a `CarWebCode/backend/src/` salvo que digan otra cosa.

| Control | ¿Existe? | Dónde | Ataque que evita |
| --- | --- | --- | --- |
| Contraseñas con hash | **Sí** (bcrypt, costo 10) | `services/user.service.ts:46` (login), `88` (alta), `107` (cambio) | Robo de contraseñas si se filtra la base |
| JWT | **Sí, en cabecera `Authorization` y `sessionStorage`**, no en cookie `httpOnly` | `user.service.ts:63-66`, `middlewares/auth.middleware.ts:13-28` | Suplantación de identidad |
| Bloqueo tras intentos fallidos | **Sí**: 3 fallos seguidos → 15 min (423) | `user.service.ts:8-9` y `43-62`, columnas `staff.failed_attempts` y `locked_until` | Fuerza bruta contra una cuenta |
| Límite de peticiones | **Sí**: login (10 fallos / 15 min por IP) y escrituras públicas (10 POST / 15 min) | `middlewares/rateLimit.ts:10` y `23` | Fuerza bruta y abuso (apartar todo el catálogo) |
| Autorización por rol | **Sí** | `auth.middleware.ts:30-42` (`staffOnly`, `managerOnly`), `routes/*.ts` | Escalada de privilegios |
| Validación de entradas | **Sí**, con `express-validator`; los campos extra se **ignoran** (el controlador solo lee `matchedData`) | `validators/*.validators.ts`, `middlewares/validate.ts` | Datos inválidos, precios inventados |
| Consultas parametrizadas | **Sí**, en todo el backend | `services/*.ts` | Inyección SQL |
| Lista blanca de tablas | **Sí** | `services/managerData.service.ts:6-55` | Inyección SQL por nombre de tabla |
| Límite de tamaño del cuerpo | **Sí** (100 KB; 70 MB solo en ofertas) | `server.ts:17-18` | Agotar memoria con cuerpos gigantes |
| Revisión de archivos subidos | **Sí** (bytes reales, tamaño, nombre aleatorio) | `utils/photo.util.ts:18-53` | Subir archivos maliciosos |
| Tokens de enlace guardados como hash | **Sí** (SHA-256) | `utils/manageToken.ts:4-15` | Uso de enlaces robados de la base |
| Respuesta igual para id o token incorrecto | **Sí** | `services/appointment.service.ts:107-119`, `saleOffer.service.ts:66-72`, `trade.service.ts:243` | Enumeración de citas |
| Bloqueos de fila y `UPDATE` condicional | **Sí** | `FOR UPDATE` en los servicios; `purchaseRequest.service.ts:68-74`, `tradeClosing.service.ts:33-42` | Condiciones de carrera (doble reserva) |
| Cabeceras de seguridad (`helmet`) | **Sí** | `server.ts:12` | *Clickjacking*, *sniffing* de tipos, quita `X-Powered-By` |
| CORS | **Sí, limitado a `FRONTEND_ORIGIN`** | `server.ts:14` | Que otra página lea las respuestas de la API |
| Manejo de errores sin filtrar datos | **Sí** | `middlewares/errorHandler.ts:9-36` | Fuga de información interna |
| Log sin datos personales | **Casi**: ids, montos y correos enmascarados. **Excepción:** rechazar, devolver y cancelar (Flujo 6) escriben en el log el texto libre del motivo o los comentarios, que podría traer datos personales | `utils/logger.ts:22-38`, `services/tradeClosing.service.ts:324`, `342` y `362` | Fuga de datos por los registros |
| Contratos privados | **Sí**: fuera de las carpetas públicas, con sesión y sin caché; los PDF no están cifrados en disco | `services/contract.service.ts:257-266`, `controllers/trade.controller.ts:61-66` | Ver datos de clientes adivinando una URL |
| Cambios de estado controlados en el servidor | **Sí** | `services/tradeStateMachine.ts`, `tradeClosing.service.ts:33-42` | Aprobar dos veces o saltarse un paso |
| Referencia de pago enmascarada en los correos | **Sí** (`****1234`) | `services/tradeClosing.service.ts:25` | Fuga de datos de pago |
| Separación de funciones (quien registra no aprueba) | **No**: un Gerente puede registrar y aprobar la misma operación | — | Fraude interno |
| Rutas protegidas en el frontend | **Sí** (solo experiencia de usuario) | `frontend/src/app/guards/role.guard.ts` | Navegación accidental |
| Rutas de pruebas de manejo protegidas | **Sí** | `routes/testDrive.routes.ts:8` | Ver clientes o agendar sin sesión |
| JWT en cookie `httpOnly` | **No** | — | Robo del token con XSS |
| Expiración por inactividad (30 min) | **No** (token fijo de 8 h) | — | Sesión abierta en una PC compartida |
| Bitácora de intentos de inicio de sesión | **No** | — | Auditoría de ataques |

#### Contraseñas con hash (bcrypt)

> **En una frase:** la base nunca guarda la contraseña, solo una huella lenta de calcular.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Guardar el resultado de una función de un solo sentido, con sal y costo, en lugar del texto original. |
| **¿Qué hace en CarWeb?** | Protege las cuentas del personal. La columna se llama `password_hash`. |
| **¿Cómo funciona?** | Ver ficha de [`bcryptjs`](#bcryptjs). Al iniciar sesión se recalcula y compara; nunca se descifra. |
| **¿Dónde y cómo se utiliza?** | `services/user.service.ts:88` (alta), `107` (edición del personal o del perfil propio), `46` (login). |
| **¿Qué pasa si se borra?** | Quien obtenga una copia de la base vería todas las contraseñas (y muchas personas las repiten en otros sitios). |
| **¿Cómo se haría en otra tecnología?** | `argon2-cffi` o `bcrypt` en Python (nunca MD5 ni SHA-1). |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/user.service.ts (líneas 87–88)
export async function registerStaff(s: StaffInput) {
  const hash = await bcrypt.hash(s.password ?? "", 10);
```

**Alternativa básica (Python `argon2`):**

```python
from argon2 import PasswordHasher

ph = PasswordHasher()
stored = ph.hash("the-password")
ph.verify(stored, "the-password")  # lanza VerifyMismatchError si no coincide
```

#### JWT en cabecera `Authorization`

> **En una frase:** el personal prueba quién es con un token firmado que vence en 8 horas.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Autenticación sin estado: el servidor no guarda sesiones; verifica la firma de cada token. |
| **¿Qué hace en CarWeb?** | El token viaja como `Authorization: Bearer …` (lo agrega `authInterceptor`) y se guarda en `sessionStorage` bajo `carweb.session`. **No es una cookie `httpOnly`**: un *script* malicioso en la página (XSS) podría leerlo. A cambio, no es vulnerable a CSRF. |
| **¿Cómo funciona?** | Ver fichas de [JWT](#jwt-json-web-token) y [`authenticateToken`](#authenticatetoken). La clave `JWT_SECRET` debe estar en `.env`; sin ella el login responde 500 y las rutas protegidas 401. |
| **¿Dónde y cómo se utiliza?** | Firma `services/user.service.ts:63-66`; verificación `middlewares/auth.middleware.ts:13-28`; almacenamiento y envío `frontend/src/app/services/auth.service.ts:41-62`. |
| **¿Qué pasa si se borra?** | Sin token, el personal no puede usar ninguna ruta protegida (401). Si `JWT_SECRET` fuera débil o se publicara, cualquiera podría fabricar tokens de gerente. |
| **¿Cómo se haría en otra tecnología?** | Sesión en servidor con cookie `httpOnly` (`express-session`); ejemplo en la ficha de JWT. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/user.service.ts (líneas 63–66)
  const secret = process.env["JWT_SECRET"];
  if (!secret) throw new Error("JWT_SECRET is not configured");
  const role = String(user["role"]);
  const token = jwt.sign({ role }, secret, { subject: String(user["staff_id"]), expiresIn: "8h" });
```

**Alternativa básica (Flask-Login con cookie de sesión):**

```python
from flask_login import LoginManager, login_required

app.config.update(SECRET_KEY=os.environ["SESSION_SECRET"],
                  SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Strict")
login_manager = LoginManager(app)

@app.get("/api/v1/users/me/profile")
@login_required
def profile():
    return {"ok": True}
```

#### Bloqueo de la cuenta tras 3 intentos fallidos

> **En una frase:** después de 3 contraseñas incorrectas seguidas, la cuenta no puede entrar durante 15 minutos.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un control contra fuerza bruta **por cuenta**: frena al atacante aunque cambie de IP. |
| **¿Qué hace en CarWeb?** | Cumple la historia `LogIn`. Con la cuenta bloqueada responde **423** aunque la contraseña sea correcta. Un acierto reinicia el contador, y una contraseña nueva puesta por el gerente desbloquea la cuenta. |
| **¿Cómo funciona?** | 1. El `SELECT` del login calcula `is_locked` con el reloj de MySQL. <br>2. Si está bloqueada, 423 sin revisar la contraseña ni tocar el contador. <br>3. Un fallo ejecuta un `UPDATE`. MySQL evalúa el `SET` de izquierda a derecha, así que las dos expresiones leen el contador anterior: el tercer fallo pone `locked_until = NOW() + 15 min` y regresa el contador a 0. <br>4. Un acierto pone el contador en 0. <br>5. Un correo inexistente responde el mismo 401 y no cuenta nada. |
| **¿Dónde y cómo se utiliza?** | `services/user.service.ts:8-9` (constantes), `32-68` (login), `104-108` (desbloqueo al cambiar contraseña); columnas en `CarWebCode/sql/schema.sql:37-38` y migración `sql/migrations/005_login_lockout.sql`. Pruebas en `tests/login.test.ts` (incluye el 423). |
| **¿Qué pasa si se borra?** | El login funciona igual, pero un atacante puede probar contraseñas sin límite por cuenta (fallo silencioso). Si se borran las columnas sin quitar el código, el login responde 500 (`Unknown column`). |
| **¿Cómo se haría en otra tecnología?** | Las mismas dos columnas y el mismo `UPDATE` desde Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/user.service.ts (líneas 47–57)
    if (user) {
      // MySQL evaluates SET from left to right, so both expressions read the old
      // failed_attempts. The 3rd failure locks the account and restarts the count.
      await pool.execute(
        `UPDATE staff
            SET locked_until = IF(failed_attempts + 1 >= ?, NOW() + INTERVAL ? MINUTE, NULL),
                failed_attempts = IF(failed_attempts + 1 >= ?, 0, failed_attempts + 1)
          WHERE staff_id = ?`,
        [MAX_FAILED_LOGINS, LOCKOUT_MINUTES, MAX_FAILED_LOGINS, user["staff_id"]],
      );
    }
```

**Alternativa básica (Python):**

```python
def register_failed_login(db, staff_id):
    with db:
        db.execute(
            """UPDATE staff
               SET locked_until = CASE WHEN failed_attempts + 1 >= 3
                                       THEN datetime('now', '+15 minutes') END,
                   failed_attempts = CASE WHEN failed_attempts + 1 >= 3
                                          THEN 0 ELSE failed_attempts + 1 END
               WHERE staff_id = ?""",
            (staff_id,),
        )
```

#### Límite de peticiones (`express-rate-limit`)

> **En una frase:** una misma IP solo puede intentar ciertas acciones un número limitado de veces.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | *Rate limiting*: contar peticiones por IP en una ventana de tiempo y responder 429 al pasarse. |
| **¿Qué hace en CarWeb?** | Dos limitadores: `loginLimiter` (10 inicios de sesión **fallidos** cada 15 min; los aciertos no cuentan) y `publicWriteLimiter` (10 POST cada 15 min en compras y ofertas, para que un *script* no aparte todo el catálogo). |
| **¿Cómo funciona?** | Ver ficha de [`express-rate-limit`](#express-rate-limit). Son constantes creadas una vez al cargar el módulo y se apagan mientras corren las pruebas (`NODE_ENV=test`). |
| **¿Dónde y cómo se utiliza?** | `middlewares/rateLimit.ts:10-31`; `routes/user.routes.ts:9`, `routes/trade.routes.ts:17` y `19`. |
| **¿Qué pasa si se borra?** | Todo sigue funcionando, pero se puede probar contraseñas o crear solicitudes sin límite desde una IP (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | `Flask-Limiter` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/middlewares/rateLimit.ts (líneas 23–31)
export const loginLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { ok: false, message: "Too many failed login attempts from this device. Try again in 15 minutes." },
  skip: skipInTests,
});
```

**Alternativa básica (Flask-Limiter):**

```python
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

limiter = Limiter(get_remote_address, app=app)

@app.post("/api/v1/users/login")
@limiter.limit("10 per 15 minutes")
def login():
    ...
```

#### Cabeceras de seguridad (`helmet`)

> **En una frase:** cada respuesta de la API lleva cabeceras que le dicen al navegador cómo protegerse.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Cabeceras HTTP de seguridad: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Strict-Transport-Security`, entre otras. |
| **¿Qué hace en CarWeb?** | Las agrega a **todas** las respuestas, incluidos los errores, y quita `X-Powered-By: Express` (que revelaba la tecnología del servidor). |
| **¿Cómo funciona?** | Ver ficha de [`helmet`](#helmet). Se registra primero en `Server`, antes de las rutas. |
| **¿Dónde y cómo se utiliza?** | `server.ts:3` y `12`. |
| **¿Qué pasa si se borra?** | La app funciona igual, pero sin esas cabeceras (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | `flask-talisman` en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/server.ts (líneas 10–14)
    // Configured here (not in start) so tests can use `server` without listening on a port.
    // Security headers (nosniff, frame protection, HSTS...) on every response, errors included.
    this.server.use(helmet());
    // Only the Angular app may read the API's responses from a browser.
    this.server.use(cors({ origin: process.env["FRONTEND_ORIGIN"] || "http://localhost:4200" }));
```

**Alternativa básica (flask-talisman):**

```python
from flask_talisman import Talisman

Talisman(app, frame_options="SAMEORIGIN", force_https=False)
```

#### Autorización por rol

> **En una frase:** cada ruta dice qué rol necesita, y el rol sale del token firmado.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Control de acceso basado en roles (RBAC). |
| **¿Qué hace en CarWeb?** | Tres niveles: público, personal (`...staffOnly`) y gerente (`...managerOnly`). El id del usuario para auditoría (`decision_by`, movimientos, quién acompaña la prueba de manejo, quién registra o aprueba) también se toma de `req.auth`, nunca del cuerpo. |
| **¿Cómo funciona?** | Ver ficha de [`requireRole`, `staffOnly` y `managerOnly`](#requirerole-staffonly-y-manageronly). |
| **¿Dónde y cómo se utiliza?** | `routes/user.routes.ts:10-15`, `car.routes.ts:9-13`, `appointment.routes.ts:11-13`, `sparePart.routes.ts:10-11`, `testDrive.routes.ts:8`, `trade.routes.ts:25-38`, `routes/index.ts:20`; por ejemplo `controllers/testDrive.controller.ts:9` toma `employeeId: req.auth!.userId`. |
| **¿Qué pasa si se borra?** | Un empleado podría hacer tareas de gerente sin que nada falle visiblemente. |
| **¿Cómo se haría en otra tecnología?** | Decorador `require_role("manager")` en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/routes/car.routes.ts (líneas 9–13)
router.get("/getAllCars", ...managerOnly, rules.inventoryListRules, cars.listInventory);
router.post("/createCar", ...managerOnly, rules.createCarRules, cars.createCar);
router.put("/updateCar/:id", ...managerOnly, rules.updateCarRules, cars.updateCar);
router.patch("/updatePrice/:id", ...managerOnly, rules.updatePriceRules, cars.updatePrice);
router.delete("/deleteCar/:id", ...managerOnly, rules.carIdRules, cars.deleteCar);
```

**Alternativa básica (Flask):**

```python
def require_role(*roles):
    def decorator(view):
        @wraps(view)
        def wrapper(*args, **kwargs):
            if g.auth["role"] not in roles:
                abort(403)
            return view(*args, **kwargs)
        return wrapper
    return decorator
# @require_role("employee", "manager")
```

#### Validación de entradas

> **En una frase:** todo lo que llega del navegador se revisa en el servidor, aunque Angular ya lo haya revisado.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Revisar tipo, formato y rango de cada dato antes de usarlo. |
| **¿Qué hace en CarWeb?** | Cadenas de `express-validator` en `validators/`, terminadas en `validate` (400 con el primer error). Los campos que no están en las reglas **se ignoran**: el controlador solo lee `matchedData(req)`, así que un `price` enviado por el navegador nunca llega al servicio y el precio siempre lo calcula el servidor. Ya no hay límites de longitud en las reglas; los topes de las columnas los hace cumplir MySQL, y `errorHandler` traduce ese rechazo a 400. |
| **¿Cómo funciona?** | Ver ficha de la [capa de validadores y modelos](#capa-de-validadores-express-validator-y-modelos). Las fechas se reconstruyen y comparan para rechazar fechas imposibles como el 31 de febrero (`validators/common.ts:7-17`). |
| **¿Dónde y cómo se utiliza?** | `validators/*.validators.ts` y `validators/common.ts`; `middlewares/validate.ts:5-12`. |
| **¿Qué pasa si se borra?** | Algunos datos los frena MySQL (CHECK, ENUM); otros entran, como citas fuera de horario o ids negativos. |
| **¿Cómo se haría en otra tecnología?** | `pydantic` en Python (con `extra="ignore"`, el valor por defecto, que también descarta campos de más). |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/validators/trade.validators.ts (línea 14) y controllers/trade.controller.ts (líneas 24–26)
export const purchaseRequestRules = [id("carId"), paymentMethod(), ...contact, appointmentDatetime("appointmentDatetime"), validate];
// ...
export const createPurchaseRequest = async (req: Request, res: Response) => {
  res.status(201).json(await requestPurchase(matchedData(req) as PurchaseRequestInput));
};
```

**Alternativa básica (pydantic):**

```python
from pydantic import BaseModel, Field

class PurchaseRequest(BaseModel):          # un campo "price" de más se descarta
    carId: int = Field(gt=0)
    paymentMethod: str = Field(pattern="^(Cash|Bank transfer|Financing)$")
    clientName: str = Field(min_length=1)
    clientEmail: str
    appointmentDatetime: str
```

#### Consultas parametrizadas

> **En una frase:** los valores del usuario nunca se pegan dentro del texto SQL.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Enviar el SQL con marcadores `?` y los valores por separado; el driver los escapa. |
| **¿Qué hace en CarWeb?** | Todas las consultas con datos del usuario usan `?`. Donde el SQL se arma con texto (filtros del catálogo, columnas del gerente, `updateStatus`), el texto viene de constantes, no del usuario. |
| **¿Cómo funciona?** | `pool.execute(sql, params)` usa sentencias preparadas de MySQL; `query(sql, params)` escapa en el cliente. En ambos casos `' OR 1=1 --` se trata como texto. |
| **¿Dónde y cómo se utiliza?** | Todos los archivos de `services/`, que son los únicos que tienen SQL. |
| **¿Qué pasa si se borra?** | Si se concatenara el correo en el login, un atacante podría entrar sin contraseña o leer toda la base (inyección SQL). |
| **¿Cómo se haría en otra tecnología?** | `cursor.execute("... WHERE email = ?", (email,))` en Python. |

**En el código de CarWeb:** ver [`catalogCondition`](#catalogcondition-y-escapelike): el texto de las condiciones es fijo y los valores van en `params`.

**Alternativa básica (Python):**

```python
def filter_cars(db, brand=None, model=None):
    where, params = ["status = 'Available'"], []
    if brand:
        where.append("brand = ?"); params.append(brand)
    if model:
        where.append("model = ?"); params.append(model)
    return db.execute(f"SELECT * FROM cars WHERE {' AND '.join(where)}", params).fetchall()
```

#### Revisión de archivos subidos

> **En una frase:** las fotos se aceptan por lo que **son**, no por lo que dicen ser.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Validar archivos por su firma binaria (*magic numbers*), tamaño y cantidad. |
| **¿Qué hace en CarWeb?** | Ofertas de venta: 3 a 10 fotos, solo JPG o PNG reales, máximo 5 MB cada una (más grande → 413). El nombre en disco es un `randomUUID()`, así nadie puede adivinar la foto de otro cliente ni elegir la ruta. |
| **¿Cómo funciona?** | Ver ficha de [`checkPhoto`](#checkphoto). El cuerpo grande solo se permite en `/api/v1/sale-offers` (70 MB). |
| **¿Dónde y cómo se utiliza?** | `utils/photo.util.ts:18-53`, `services/saleOffer.service.ts:45-53`, `server.ts:17`. En el navegador, además, `checkPhotos` (`frontend/src/app/pages/sell-my-car/sell-my-car.component.ts:34`). |
| **¿Qué pasa si se borra?** | Se podrían guardar archivos peligrosos en el servidor; con un nombre elegido por el usuario, incluso escribir fuera de la carpeta. |
| **¿Cómo se haría en otra tecnología?** | En Flask, leyendo los primeros bytes y usando un `uuid4()` como nombre. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/saleOffer.service.ts (líneas 45–53)
function checkPhotos(photos: unknown[]): Photo[] {
  if (photos.length < MIN_PHOTOS || photos.length > MAX_PHOTOS) {
    throw new HttpError(400, `Send between ${MIN_PHOTOS} and ${MAX_PHOTOS} photos.`);
  }
  const checked = photos.map(checkPhoto);
  if (checked.includes("too-large")) throw new HttpError(413, "Every photo must be 5 MB or less.");
  if (checked.includes("invalid")) throw new HttpError(400, "Every photo must be a real JPG or PNG image.");
  return checked as Photo[];
}
```

**Alternativa básica (Flask):**

```python
@app.post("/upload")
def upload():
    files = request.files.getlist("photos")
    if not 3 <= len(files) <= 10:
        return {"message": "Send between 3 and 10 photos."}, 400
    for f in files:
        data = f.read(5 * 1024 * 1024 + 1)
        if len(data) > 5 * 1024 * 1024:
            return {"message": "Every photo must be 5 MB or less."}, 413
        if not data.startswith((b"\xff\xd8\xff", b"\x89PNG")): return {"message": "Not a real JPG or PNG."}, 400
        Path(f"uploads/cars/{uuid4()}.img").write_bytes(data)
    return {"ok": True}, 201
```

#### Tokens de enlace guardados como hash

> **En una frase:** el enlace del cliente funciona como una contraseña, así que se guarda igual: solo su huella.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Guardar `SHA-256(token)` en lugar del token. |
| **¿Qué hace en CarWeb?** | Es la "identidad" del cliente sin cuenta: da acceso a ver, mover y cancelar su cita, y a ver y cancelar su solicitud de compra o venta. |
| **¿Cómo funciona?** | 32 bytes aleatorios (256 bits) hacen imposible adivinarlo, por eso basta SHA-256 sin sal (bcrypt solo hace falta para contraseñas cortas elegidas por personas). En las consultas GET el token va en la cabecera `X-Manage-Token` (`validators/appointment.validators.ts:7`), para que no quede en los registros del servidor. |
| **¿Dónde y cómo se utiliza?** | `utils/manageToken.ts:4-15`; comparación con `hashManageToken` en `services/appointment.service.ts:111` y `135`, `saleOffer.service.ts:69` y `163`, y `trade.service.ts:246`. Columna `manage_token_hash CHAR(64)` con `UNIQUE`. |
| **¿Qué pasa si se borra?** | Si se guardara el token en claro, quien lea la base (por ejemplo, desde un respaldo) podría cancelar las citas y solicitudes de todos los clientes. |
| **¿Cómo se haría en otra tecnología?** | `secrets` + `hashlib` en Python (ver ficha de `node:crypto`). |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/utils/manageToken.ts (líneas 3–15)
/** SHA-256 (hex) of a "manage your appointment" token: the only form the database keeps. */
export function hashManageToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
// ...
export function createManageToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("hex");
  return { token, hash: hashManageToken(token) };
}
```

**Alternativa básica (Python):**

```python
import hashlib, secrets

def create_manage_token():
    token = secrets.token_hex(32)
    return token, hashlib.sha256(token.encode()).hexdigest()

def find_managed(db, appointment_id, token):
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    return db.execute("SELECT * FROM appointments WHERE appointment_id = ? AND manage_token_hash = ?",
                      (appointment_id, token_hash)).fetchone()
```

#### CORS limitado

> **En una frase:** solo la página de CarWeb puede leer, desde el navegador, las respuestas de la API.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | *Cross-Origin Resource Sharing*: reglas con las que el navegador permite a una página leer respuestas de otro dominio. |
| **¿Qué hace en CarWeb?** | Responde `Access-Control-Allow-Origin` con el origen de `FRONTEND_ORIGIN` (por defecto `http://localhost:4200`). |
| **¿Cómo funciona?** | Ver ficha de [`cors`](#cors). CORS lo hace cumplir el **navegador**: no bloquea a `curl` ni a un *script* del servidor, por eso no sustituye a la autenticación. |
| **¿Dónde y cómo se utiliza?** | `server.ts:14`. |
| **¿Qué pasa si se borra?** | Con el proxy de desarrollo no cambia nada; sin `cors()`, un frontend en otro dominio no podría leer la API. Si se vuelve a `cors()` sin opciones, cualquier página podría leer las respuestas públicas. |
| **¿Cómo se haría en otra tecnología?** | `CORS(app, origins=["https://carweb.example"])` en Flask. |

**En el código de CarWeb:** ver el fragmento de `server.ts` en la ficha de `helmet`, arriba.

**Alternativa básica (Flask):**

```python
from flask_cors import CORS

CORS(app, origins=[os.environ.get("FRONTEND_ORIGIN", "http://localhost:4200")])
```

#### Manejo de errores sin filtrar datos

> **En una frase:** el cliente recibe un mensaje corto; el detalle técnico se queda en la consola del servidor.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | No devolver *stack traces*, SQL ni mensajes del driver al cliente. |
| **¿Qué hace en CarWeb?** | Los errores inesperados responden `{ message: "Internal server error" }`. Los esperados (400, 404, 409, 413, 422, 423, 503) dan un mensaje pensado para el usuario. Los errores de Express marcados como seguros (JSON mal formado, cuerpo demasiado grande) y los valores que MySQL rechaza (texto demasiado largo, CHECK) se traducen a un mensaje fijo. |
| **¿Cómo funciona?** | Ver ficha de [`errorHandler`](#errorhandler-y-notfoundhandler). Ningún controlador tiene `try/catch`: todo error llega al manejador central. |
| **¿Dónde y cómo se utiliza?** | `middlewares/errorHandler.ts:9-36`. |
| **¿Qué pasa si se borra?** | Express mostraría el *stack trace* con rutas de archivos y, a veces, el SQL fallido. |
| **¿Cómo se haría en otra tecnología?** | `@app.errorhandler(Exception)` en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/middlewares/errorHandler.ts (líneas 9–21)
function clientError(err: unknown): { status: number; message: string } | null {
  if (typeof err !== "object" || err === null) return null;
  const { status, expose, type, code } = err as Record<string, unknown>;
  if (type === "entity.too.large") return { status: 413, message: "The request is too large" };
  if (type === "entity.parse.failed") return { status: 400, message: "The request body is not valid JSON" };
  if (["ER_DATA_TOO_LONG", "ER_CHECK_CONSTRAINT_VIOLATED", "ER_WARN_DATA_OUT_OF_RANGE", "ER_TRUNCATED_WRONG_VALUE"].includes(String(code))) {
    return { status: 400, message: "A value is too long or not valid" };
  }
  if (typeof status === "number" && status >= 400 && status < 500 && expose === true) {
    return { status, message: "The request could not be processed" };
  }
  return null;
}
```

**Alternativa básica (Flask):**

```python
@app.errorhandler(Exception)
def unexpected(error):
    app.logger.exception(error)          # detalle solo en el servidor
    return {"message": "Internal server error"}, 500
```

> **Para la presentación:** si preguntan por seguridad, empieza por lo fuerte: bcrypt, bloqueo tras 3 intentos, límite por IP, tokens con hash, SQL parametrizado, revisión de bytes de las fotos, contratos privados, `helmet` y CORS limitado. Después reconoce lo pendiente: el JWT en `sessionStorage` (riesgo de XSS), la falta de expiración por inactividad y de bitácora de inicios de sesión, los motivos que quedan en el log y que un mismo Gerente pueda registrar y aprobar.

---

## 10. Pruebas

En la limpieza para la entrega final las pruebas se redujeron al **núcleo del backend**: **21 pruebas automáticas** en 5 archivos, todas sin base de datos real. El frontend **no tiene pruebas** (se quitaron los archivos `*.spec.ts`), tampoco hay pruebas contra MySQL real, ni medición de cobertura, ni pruebas E2E (de punta a punta en un navegador).

| Tipo | Herramienta | Dónde | Cómo se corre |
| --- | --- | --- | --- |
| Unitarias del backend (funciones puras) | Vitest | `tests/pricing.engine.test.ts`, `tests/tradeStateMachine.test.ts` | `cd CarWebCode/backend && npm test` (`vitest run`) |
| Integración HTTP del backend (ruta → *middleware* → validadores → controlador → servicio, con la base simulada) | Vitest + Supertest | `tests/login.test.ts`, `tests/cars.test.ts`, `tests/appointments.test.ts` | igual |
| Pruebas contra MySQL real | — | Ya no existen | — |
| Frontend | — | Ya no existen | — |
| E2E | — | No existen | — |

En Windows, corre las pruebas desde **PowerShell o CMD** con la ruta `D:\...`. Desde Git Bash (`/d/...`) Vitest carga dos copias de sí mismo y **todas** las suites fallan. Como ninguna prueba usa MySQL, no hace falta tener la base levantada ni crear bases de prueba.

### Archivos de prueba del backend

| Archivo | Qué prueba | Pruebas |
| --- | --- | --- |
| `tests/login.test.ts` | Login correcto (token y usuario), contraseña incorrecta (401), cuenta bloqueada (423) y cuerpo incompleto (400) | 4 |
| `tests/cars.test.ts` | Catálogo con paginación, página inválida (400), detalle, auto inexistente (404) e inventario solo con sesión (401) | 5 |
| `tests/appointments.test.ts` | Crear cita con su token (201 y `commit`), auto no disponible (409 y `rollback`), fuera de horario (400), correo inválido (400) y lista solo para el personal | 5 |
| `tests/pricing.engine.test.ts` | Cargo administrativo, descuento de contado y cargo de financiamiento, kilometraje y llantas, margen de la agencia en ventas, y 422 sin precio base | 5 |
| `tests/tradeStateMachine.test.ts` | Cambios permitidos del Flujo 6 y 409 en cualquier otro | 2 |
| **Total (5 archivos)** | | **21** |

Dos archivos de apoyo, sin pruebas propias:

| Archivo | Qué hace |
| --- | --- |
| `tests/mockDb.ts` | Un `pool` y una `conn` falsos hechos con `vi.fn()`. Cada archivo de prueba lo pone en lugar de `src/conf/dbConnection.ts` con `vi.mock`; `conn` tiene `beginTransaction`, `commit`, `rollback` y `release`, así que `withTransaction` funciona igual que con MySQL. |
| `tests/helpers.ts` | `app()`: crea un `Server` real con todas las rutas (`routes/index.ts`), sin abrir un puerto. |

**Lo que quedó sin pruebas automáticas** (se revisa a mano con la base `carweb` y el *seed*): compra y venta (Flujo 4), cierre de operaciones (Flujo 6), administración de personal, inventario del gerente, pruebas de manejo, refacciones, la tarea de 72 horas, los límites de peticiones y todo el frontend.

> **Para la presentación:** "Dejamos 21 pruebas del núcleo del backend que corren en segundos y sin base de datos: el inicio de sesión con su bloqueo, el catálogo, agendar una cita, el motor de precios y la máquina de estados. Son las reglas que, si se rompen, afectan a todos los usuarios. Lo demás se probó a mano contra MySQL."

#### Prueba de integración

> **En una frase:** una prueba que revisa que varias piezas funcionen **juntas**, no una función aislada.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una prueba que ejercita varias capas reales a la vez; solo se simulan los bordes externos (base de datos, disco, red). |
| **¿Qué hace en CarWeb?** | `login.test.ts`, `cars.test.ts` y `appointments.test.ts` levantan un `Server` real con rutas, *middleware*, validadores, controladores y servicios reales; solo el `pool` es falso. Así comprueban, por ejemplo, que sin token el inventario responde 401 o que un correo inválido lo frena `express-validator` con 400. |
| **¿Cómo funciona?** | 1. `vi.mock("../src/conf/dbConnection.ts", () => import("./mockDb.ts"))` cambia la base por la falsa. <br>2. `process.env["JWT_SECRET"]` se pone con un secreto de prueba. <br>3. `request(app()).post(...)` recorre todas las capas. <br>4. `expect` revisa el estado HTTP, el cuerpo y, si hay transacción, que se llamó `commit` o `rollback`. |
| **¿Dónde y cómo se utiliza?** | `tests/login.test.ts`, `tests/cars.test.ts`, `tests/appointments.test.ts`. |
| **¿Qué pasa si se borra?** | La app sigue funcionando, pero un cambio que rompa permisos (por ejemplo, quitar `...managerOnly` de una ruta) o el bloqueo de la cuenta ya no lo detectaría ninguna prueba. |
| **¿Cómo se haría en otra tecnología?** | `pytest` con `app.test_client()` de Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/tests/login.test.ts (líneas 7–25)
vi.mock("../src/conf/dbConnection.ts", () => import("./mockDb.ts"));

process.env["JWT_SECRET"] = "test-secret";
const hash = bcrypt.hashSync("12345678", 4);
const staff = { staff_id: 1, name: "Ana", email: "ana@carweb.com", password_hash: hash, role: "manager", is_locked: 0 };

describe("POST /api/v1/users/login", () => {
  beforeEach(() => {
    db.execute.mockReset();
    db.execute.mockResolvedValue([[]]);
  });

  it("returns a token and the user with the right password", async () => {
    db.execute.mockResolvedValueOnce([[staff]]);
    const res = await request(app()).post("/api/v1/users/login").send({ email: "ana@carweb.com", password: "12345678" });
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toEqual({ id: 1, name: "Ana", email: "ana@carweb.com", role: "manager" });
  });
```

**Alternativa básica (pytest + Flask):**

```python
import jwt, pytest
from app import create_app

@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "test-secret")
    return create_app(db=FakeDb()).test_client()

def test_employee_cannot_create_car(client):
    token = jwt.encode({"sub": "1", "role": "employee"}, "test-secret", "HS256")
    res = client.post("/api/v1/cars/createCar", headers={"Authorization": f"Bearer {token}"}, json={})
    assert res.status_code == 403
```

#### Mock (doble de prueba)

> **En una frase:** un objeto falso que reemplaza a uno real para controlar lo que responde y revisar cómo lo llamaron.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un doble de prueba: imita la interfaz de una dependencia (la base, el disco) y registra sus llamadas. |
| **¿Qué hace en CarWeb?** | `tests/mockDb.ts` es el único *mock*: el `pool` y la conexión de MySQL hechos con `vi.fn()`. Lo comparten todas las pruebas HTTP. |
| **¿Cómo funciona?** | `mockResolvedValueOnce` define, en orden, qué devuelve cada consulta. Luego `expect(conn.commit).toHaveBeenCalled()` comprueba que la transacción se confirmó, o `rollback` que se deshizo. |
| **¿Dónde y cómo se utiliza?** | `tests/mockDb.ts:4-18`; se usa en `tests/appointments.test.ts:31-44`, `tests/login.test.ts:14-20` y `tests/cars.test.ts`. |
| **¿Qué pasa si se borra?** | Las pruebas intentarían conectarse a MySQL real y fallarían sin una base. **Ojo:** un *mock* responde lo que la prueba le dice, así que no detecta un SQL con una columna mal escrita; eso solo lo detecta MySQL real (por eso los flujos grandes se revisaron a mano contra la base). |
| **¿Cómo se haría en otra tecnología?** | `unittest.mock.MagicMock` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/tests/appointments.test.ts (líneas 31–44)
  it("creates the appointment and returns the token of the manage link", async () => {
    db.execute.mockResolvedValueOnce([[{ status: "Available" }]]).mockResolvedValueOnce([{ insertId: 12 }]);
    const res = await request(app()).post("/api/v1/appointments").send(appointment);
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ appointmentId: 12, status: "Pending", manageToken: expect.any(String) });
    expect(conn.commit).toHaveBeenCalled();
  });

  it("answers 409 when the car is not available", async () => {
    db.execute.mockResolvedValueOnce([[{ status: "Sold" }]]);
    const res = await request(app()).post("/api/v1/appointments").send(appointment);
    expect(res.status).toBe(409);
    expect(conn.rollback).toHaveBeenCalled();
  });
```

**Alternativa básica (Python `unittest.mock`):**

```python
from unittest.mock import MagicMock

def test_create_commits_once():
    db = MagicMock()
    db.execute.return_value.fetchone.return_value = ("Available",)
    create_appointment(db, {"carId": 3, "clientEmail": "sofia@example.com", "datetime": "2026-12-14 10:00"})
    assert db.commit.call_count == 1
    db.rollback.assert_not_called()
```

---

## 11. Glosario

| Término | Definición |
| --- | --- |
| ACID | Propiedades de una transacción: atómica (todo o nada), consistente, aislada y durable. |
| API REST | Forma de exponer funciones por HTTP usando URLs para los recursos y métodos (GET, POST, PUT, PATCH, DELETE) para las acciones. |
| Async/await | Sintaxis de JavaScript para esperar operaciones lentas (como la base de datos) sin bloquear el servidor. |
| Bcrypt | Algoritmo de hash de contraseñas, lento a propósito y con sal. |
| Blob | Objeto del navegador que guarda bytes, como un PDF descargado. |
| Bloqueo de cuenta | Impedir el inicio de sesión de una cuenta durante un tiempo después de varios intentos fallidos. |
| Bloqueo de hueco (*gap lock*) | Bloqueo de InnoDB sobre el espacio entre registros de un índice; impide que otra transacción inserte ahí. |
| CHECK | Restricción de SQL que obliga a que cada fila cumpla una condición. |
| Cliente-servidor | Arquitectura donde un programa (cliente) pide y otro (servidor) responde. |
| Columna generada | Columna cuyo valor calcula la base de datos a partir de otras columnas. |
| Componente | Pieza de pantalla de Angular con plantilla, lógica y estado. |
| Contador de documentos | Fila de `document_counters` con el último número de contrato o recibo de un año. |
| CORS | Reglas del navegador para permitir que una página lea respuestas de otro dominio. |
| Controlador | Capa que recibe la petición HTTP ya validada, llama al servicio y escribe la respuesta; en CarWeb cada uno es una función de una o dos líneas. |
| Deadlock | Dos transacciones que se esperan mutuamente para siempre; MySQL cancela una de ellas. |
| Desglose de precio | Lista de conceptos (base, ajustes, cargos y descuentos) que suman el precio final. |
| Endpoint | Combinación de método HTTP y ruta que hace una tarea, por ejemplo `POST /api/v1/appointments`. |
| ENUM | Tipo de columna de MySQL que solo acepta valores de una lista fija. |
| Enumeración | Ataque que prueba muchos valores (ids, correos) para descubrir cuáles existen. |
| Express | *Framework* de Node.js para crear servidores HTTP. |
| `FOR UPDATE` | Cláusula de SQL que bloquea las filas leídas hasta que termina la transacción. |
| Función pura | Función que, con los mismos datos, siempre da el mismo resultado y no lee ni cambia nada externo. |
| Guard | Función de Angular que decide si se puede abrir una ruta. |
| Hash | Resultado de una función de un solo sentido; no se puede regresar al dato original. |
| Helmet | Librería de Express que agrega cabeceras HTTP de seguridad. |
| Hidratación | Proceso en que Angular hace interactivo el HTML que llegó del servidor. |
| Índice | Estructura ordenada que acelera búsquedas en una tabla. |
| Inyección SQL | Ataque que mete código SQL en un dato para alterar la consulta. |
| Interceptor | Función de Angular que modifica todas las peticiones HTTP; en CarWeb, `authInterceptor` agrega el token del personal. |
| JWT | *JSON Web Token*: credencial firmada que el servidor puede verificar sin guardar sesiones. |
| Lazy loading | Cargar el código de una página solo cuando el usuario la abre. |
| Límite de peticiones (*rate limiting*) | Contar las peticiones de una IP en un tiempo y rechazarlas (429) al pasarse. |
| Llave foránea | Columna que debe apuntar a una fila existente de otra tabla. |
| Máquina de estados | Regla que define los estados posibles y qué cambios entre ellos son válidos. |
| Middleware | Función que se ejecuta antes del controlador para revisar o modificar la petición. |
| Modelo | En CarWeb, archivo de `models/` con los tipos (interfaces) y constantes de un módulo, por ejemplo los estados permitidos. |
| Migración | Archivo que cambia el esquema de una base que ya existe, por ejemplo `006_flow6_closing.sql`. |
| `matchedData` | Función de `express-validator` que devuelve solo los campos que pasaron por las reglas; los demás se ignoran. |
| Mock | Objeto falso que reemplaza a uno real en una prueba. |
| Monolito modular | Una sola aplicación desplegada, dividida internamente en módulos del negocio. |
| MVC | Modelo-Vista-Controlador: separa datos, pantalla y lógica que atiende peticiones. |
| Observable | Objeto de RxJS que entrega valores con el tiempo; las peticiones de `HttpClient` lo devuelven. |
| ORM | Librería que traduce objetos del programa a tablas sin escribir SQL; CarWeb no usa ninguno (SQL directo con `mysql2`). |
| Pool de conexiones | Grupo de conexiones abiertas a la base que se reutilizan entre peticiones. |
| Precio negociado (`price_override`) | Precio final distinto del calculado; queda marcado para que el gerente lo revise. |
| Proxy | Intermediario; en desarrollo, `ng serve` reenvía `/api` al backend. |
| Reserva de 72 horas | Tiempo que un auto queda apartado para el cliente que pidió comprarlo. |
| `rxResource` | Utilidad de Angular que carga datos con un Observable y expone `value`, `error` y `reload`. |
| Servicio | En el backend, módulo de funciones con las reglas de negocio y el SQL; en Angular, clase compartida que habla con la API. |
| Signal | Valor reactivo de Angular; al cambiar, la pantalla se actualiza sola. |
| SPA | *Single Page Application*: una sola página que cambia su contenido sin recargar. |
| SSR | *Server-Side Rendering*: generar el HTML en el servidor. |
| Soft delete (baja lógica) | Marcar un registro como inactivo en vez de borrarlo. |
| Token de enlace | Valor secreto en la URL que identifica al cliente sin cuenta. |
| Transacción | Grupo de cambios que se guarda completo o no se guarda. |
| Trigger | Código que la base ejecuta sola ante un INSERT, UPDATE o DELETE. |
| TypeScript | JavaScript con tipos estáticos. |
| UNIQUE | Restricción que impide valores repetidos en una columna o combinación de columnas. |
| Validación | Revisar que un dato tenga el tipo, formato y rango correctos; en el backend, con cadenas de `express-validator`. |
| XSS | Ataque que inyecta *scripts* en una página para robar datos del usuario, como tokens en `sessionStorage`. |

---

## 12. Repaso de una página para antes de presentar

### El proyecto en 5 oraciones

1. CarWeb es un sistema web de compra-venta de autos usados para una sola agencia.
2. El cliente no tiene cuenta: agenda citas, aparta un auto 72 horas para comprarlo u ofrece el suyo, y todo lo administra con un enlace secreto.
3. El personal inicia sesión con JWT para atender citas, inspeccionar autos, registrar operaciones y generar contratos; el Gerente aprueba y administra inventario, refacciones y personal.
4. Está hecho con Angular 22 + Tailwind en el frontend, Node.js + Express 5 en TypeScript en el backend y MySQL 8 con 16 tablas.
5. Conserva 21 pruebas automáticas del núcleo del backend (login, catálogo, citas, motor de precios y máquina de estados) que corren sin base de datos; el resto se probó a mano contra MySQL.

### Tecnología → por qué se eligió

| Tecnología | Por qué |
| --- | --- |
| Angular | Estructura clara (componentes, servicios, *guards*), tipado fuerte y rutas con carga bajo demanda. |
| TypeScript | Un mismo lenguaje en frontend y backend, con errores detectados al compilar. |
| Tailwind CSS | Estilos rápidos y consistentes sin escribir archivos CSS por componente. |
| Node.js + Express | Ligero, muy conocido y suficiente para una API REST de una agencia. |
| MySQL 8 | Relacional, con transacciones, llaves foráneas, CHECK y triggers para proteger las reglas. |
| mysql2 (SQL directo) | Control total del SQL, `FOR UPDATE`, `UPDATE` condicionales y transacciones explícitas. |
| JWT | Sesión sin estado en el servidor; fácil de verificar en cada petición. |
| express-validator | Reglas de entrada declarativas por ruta, con un solo formato de error (400 `{ message }`). |
| bcrypt | Estándar para guardar contraseñas de forma segura. |
| express-rate-limit y helmet | Protección estándar contra fuerza bruta y cabeceras de seguridad con una línea cada una. |
| pdfkit | Crea el contrato en PDF desde Node.js, sin abrir un navegador. |
| Vitest + Supertest | Rápido, compatible con TypeScript y permite probar la API completa sin abrir un puerto. |

### La arquitectura en 3 oraciones

1. Es cliente-servidor: Angular consume una API REST bajo `/api/v1`.
2. El backend es un monolito modular en capas: rutas → *middleware* y validadores → controladores → servicios (con el SQL) → MySQL; cada capa es un módulo de funciones simples y `routes/index.ts` solo monta los routers.
3. Los precios salen de una función pura (`calculatePrice`), las acciones del Flujo 6 consultan una máquina de estados, toda transacción pasa por `withTransaction` y la base refuerza las reglas con restricciones.

### Un renglón por flujo

| Flujo | Qué hace | Punto más difícil |
| --- | --- | --- |
| 1. Acceso y catálogo | Login del personal, catálogo paginado y detalle | Bloqueo tras 3 intentos con el reloj de MySQL y rol firmado en el JWT |
| 2. Inventario | Alta, edición, precio y baja lógica de autos | No cambiar un auto con operación activa; solo el Gerente puede registrar movimientos, aunque la ruta deja entrar a Empleados |
| 3. Citas | Agendar, confirmar, mover y cancelar | Token con hash, `FOR UPDATE` contra dobles reservas y cancelación en cascada de la operación (D9) |
| 4. Compra-venta y precio | Cotización, compra con reserva de 72 h, oferta de venta y desglose | Un `UPDATE` condicional decide quién se queda el auto; el servidor siempre calcula el precio |
| 5. Atención en la agencia | Agendar pruebas de manejo, marcar la cita como atendida, revisar documentos y registrar inspecciones | Detección de traslapes serializada por auto; la inspección aún no recalcula el precio |
| 6. Cierre | Registrar, generar el contrato en PDF, aprobar, rechazar, devolver y cancelar | La base y el PDF deben quedar de acuerdo: todo en una transacción, y el archivo se descarta si falla; números sin repetir y sin doble aprobación |
| 7. Refacciones e ingresos | Catálogo y alta de refacciones | Falta compra y reporte; recibos solo en tabla de lectura |

### Las 13 decisiones técnicas más importantes

| # | Decisión | Justificación |
| --- | --- | --- |
| 1 | El cliente no tiene cuenta; se identifica con un token de enlace | Menos fricción para el cliente; los datos personales viven solo en `appointments`. |
| 2 | Guardar solo el SHA-256 del token | Si se filtra la base, los enlaces no sirven. |
| 3 | Apartar el auto con un `UPDATE ... WHERE status = 'Available'` | Solo una petición puede ganar, aunque lleguen dos al mismo tiempo. |
| 4 | El precio lo calcula siempre el servidor con una función pura | El cliente no puede imponer un precio y el cálculo es fácil de probar. |
| 5 | Reglas también en MySQL (CHECK, UNIQUE, FK compuesta, triggers) | La base protege los datos aunque el código tenga un error. |
| 6 | Columna generada `active_car_id` con UNIQUE | Un auto solo puede tener una operación activa (MySQL no tiene índices parciales). |
| 7 | Correos (`sendMail`) **después** del `COMMIT` | Un correo lento o fallido nunca deshace ni retrasa la solicitud. |
| 8 | Capas de funciones simples (controlador delgado, servicio con el SQL) y validación con `express-validator` | Menos código que leer y un solo lugar por regla; las pruebas simulan solo el `pool`. |
| 9 | Bloqueo por cuenta + límite por IP en el login | Frena la fuerza bruta venga de una IP o de muchas. |
| 10 | Tarea de reservas con `setInterval` en el backend | No depende del `event_scheduler` de MySQL y cada reserva se libera en su propia transacción. |
| 11 | Máquina de estados, bloqueo `FOR UPDATE` y `UPDATE` condicional en el Flujo 6 | Nadie se salta un paso ni se aprueba dos veces, aunque lleguen dos peticiones a la vez. |
| 12 | Números consecutivos con una tabla de contadores dentro de la transacción | No se repiten y un `ROLLBACK` no gasta el número. |
| 13 | El PDF se genera antes del `COMMIT` y se puede descartar | Si el PDF falla, la operación no se registra; si falla la base, el archivo se descarta. |

---

## 13. Diferencias entre la documentación y el código

Lista de lo que la documentación (o la descripción del proyecto) promete y el código **no** hace igual. Úsala para no prometer de más. Refleja la rama `cleanup/final-delivery` después de la limpieza para la entrega final (2026-12-13), aún sin commit.

### Flujos y funciones

| Documentado | Código |
| --- | --- |
| Flujo 5: inspección (US-15) y verificación de documentos (US-16) | Solo lo mínimo para el Flujo 6: condiciones y resultado de la inspección, y documentos `Received` o `Rejected`. No se suben fotos ni archivos, y la inspección no cambia el precio (la función `recalculateForTrade`, que no tenía *endpoint*, se quitó en la limpieza). |
| Flujo 6: registrar compra y venta, aprobar operaciones y generar contrato en PDF | **Ya existe** para autos. Las refacciones quedan para el Flujo 7, el contrato no tiene firma electrónica y el recibo solo es un registro en la base. Cada integrante debe correr `sql/migrations/006_flow6_closing.sql`. |
| Flujo 6: se puede rechazar una operación `In progress` (tabla de la máquina de estados) | La tabla lo permite para el futuro, pero `reject` responde 409: solo funciona en `Pending approval`. |
| Flujo 7: comprar refacciones (US-12) y consultar recibos e ingresos (US-23) | Solo catálogo, alta y tabla de recibos de solo lectura, sin totales. |
| US-21: totales por estado y valor del inventario | No hay totales en `manager-inventory`. |
| US-22: movimientos de autos y movimiento automático al aprobar una operación | El automático **ya existe** para autos (Flujo 6). No se pueden registrar a mano movimientos de autos. Los de refacciones y la vista `/manager/data/stock-movements` funcionan para el Gerente desde el 2026-12-01. |
| Correos de confirmación (citas y solicitudes) | `sendMail` solo los escribe en el log (no hay servidor de correo). Además, **agendar una cita normal no manda ningún correo**: el enlace se muestra en pantalla. |
| US-06/US-07: registrar en bitácora la acción `Created` | Solo se registran `Modified` y `Cancelled`. |
| US-14: registrar inicio, fin y observaciones de la prueba | Solo se agenda; no se cambia el estado del auto ni se revisa `test_drive_authorized`. |
| `notifications` "la pantalla del empleado las puede leer" | Se escriben, pero ninguna pantalla ni *endpoint* las muestra. |

### Seguridad

| Documentado (`Documentation/Tecnical_Data/Security.md`, historias) | Código |
| --- | --- |
| JWT en cookie `httpOnly` (descripción del proyecto) | JWT en cabecera `Authorization`, guardado en `sessionStorage`. |
| Sesión que expira por 30 minutos de inactividad | El token dura 8 horas fijas; `sessionStorage` se borra al cerrar la pestaña. |
| Bitácora de intentos de inicio de sesión (fecha, IP, resultado) | No existe. |
| Rol "Customer" con permisos | No hay cuentas de cliente (decisión de diseño posterior). |
| Movimientos de stock solo por el Gerente (`RecordStockInAndStockOut`, esquema) | La ruta deja entrar a Empleados (`staffOnly`), pero la base rechaza su movimiento y la API responde 500 en lugar de 403. |
| Bloqueo de 15 min tras 3 intentos, límite de peticiones, cabeceras y CORS | **Ya existen** (cambios del 2026-11-28). Cada integrante debe correr `sql/migrations/005_login_lockout.sql`. |
| El log guarda solo ids, fechas y montos (comentario de `utils/logger.ts`) | El Flujo 6 también guarda el motivo o los comentarios que escribe el personal. |

### Tecnología y base de datos

| Documentado | Código |
| --- | --- |
| Base de datos de 12 tablas (descripción del proyecto) | `schema.sql` crea **16**: se agregaron `trade_logs`, `appointment_logs`, `notifications` y `document_counters`. El `README.md` ya dice 16. |
| Backend en Java 17 y PDFs generados en Java (`TechnologyStacks.md`, `Architecture.md`) | Todo el backend es Node.js + TypeScript; no hay Java. Los contratos en PDF se generan con `pdfkit`. |
| Acceso a datos con Prisma u ORM | `mysql2` con SQL directo; no hay ORM (Sequelize se quitó en la limpieza). |
| Validación con esquemas (`zod`) | `express-validator` en todas las rutas con datos de entrada. |
| Pruebas con Jest, en backend y frontend | Vitest, solo en el backend (21 pruebas); el frontend no tiene pruebas. |
| `node-cron`, `multer`, `file-type`, `nodemailer` | No se usan: `setInterval`, fotos en base64, revisión propia de bytes y `sendMail` (solo log). |
| Docker y GitHub Actions | No existen. |
| Migraciones | Solo hay tres (`004_flow4_payment_method.sql`, `005_login_lockout.sql` y `006_flow6_closing.sql`) y se corren a mano. `schema.sql` ya incluye sus cambios para bases nuevas. |
| `npm run dev` con `nodemon` | Se usa `tsx --watch`. |
