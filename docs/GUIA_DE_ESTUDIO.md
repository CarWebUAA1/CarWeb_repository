# Guía de estudio del código de CarWeb

> Guía para explicar y defender CarWeb en la presentación final. Describe el código de la rama `Development` al día con `origin/Development` (commit `e017d93`, PR #36 del Flujo 4), más los cambios de seguridad del 2026-11-28 (bloqueo del login, límite de intentos, `helmet`, CORS limitado y pruebas de manejo protegidas). Todas las rutas de archivo son relativas a la raíz del repositorio (`CarWeb_repository/`).

> **Aviso importante antes de estudiar:** los cambios de seguridad del 2026-11-28 **todavía no están en ningún commit**. Si tu equipo usa otra copia, revisa la [sección 13](#13-diferencias-entre-la-documentación-y-el-código) para no prometer algo que su versión no tenga. Cada integrante debe correr las migraciones `004_flow4_payment_method.sql` y `005_login_lockout.sql` en su base `carweb`.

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
| Ver una operación completa con los datos del cliente | — | Sí | Sí |
| Ver catálogo de refacciones | Sí | Sí | Sí |
| Iniciar sesión y editar su propio perfil | — | Sí | Sí |
| Confirmar, rechazar, cancelar y reprogramar citas | — | Sí | Sí |
| Agendar pruebas de manejo | — | Sí | Sí (la pantalla lo permite) |
| Registrar entrada o salida de refacciones | — | Sí (ver bug en 6.2) | Sí |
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

### Ciclo de vida de un auto

El diagrama muestra el ciclo **planeado**. Las cajas grises son pasos que **aún no tienen código** (ver sección 13).

```mermaid
flowchart LR
    A["Alta en inventario<br/>POST /cars/createCar"] --> B["Catálogo público<br/>status Available"]
    B --> C["Cita del cliente<br/>POST /appointments"]
    B --> R["Solicitud de compra<br/>POST /purchase-requests<br/>status Reserved 72 h"]
    R -. "vence a las 72 h" .-> B
    C --> D["Prueba de manejo<br/>POST /test-drives"]
    C --> E["Inspección"]
    R --> F["Operación de compra o venta<br/>tabla trades"]
    D --> F
    E --> F
    F --> G["Aprobación del gerente"]
    G --> H["Vendido<br/>status Sold"]
    S["Cliente ofrece su auto<br/>POST /sale-offers"] --> F
    classDef pendiente fill:#e5e5e5,stroke:#888,color:#555
    class E,G,H pendiente
```

> **Para la presentación:** di "el cliente no tiene cuenta; su identidad es un token secreto que solo él tiene, y en la base guardamos únicamente su hash SHA-256".

---

## 2. Cómo funciona de punta a punta

Una acción en la pantalla viaja así: componente de Angular → servicio de Angular → petición HTTP → Express (ruta → middleware → controlador → servicio → repositorio) → MySQL, y la respuesta regresa por el mismo camino.

### Recorrido de una petición real: agendar una cita

1. **Componente.** En `/cars/:id`, el cliente pulsa "Schedule appointment" (`CarWebCode/frontend/src/app/pages/car-detail/car-detail.component.html:47`). Se abre `AppointmentModalComponent`.
2. **Validación en el navegador.** El modal valida nombre, teléfono, correo, fecha futura, máximo 30 días y horario de atención (`components/appointment-modal/appointment-modal.component.ts:116`). Si todo está bien, emite el evento `submitted`.
3. **Servicio de Angular.** `CarDetailComponent.submitAppointment` agrega el `carId` y llama a `AppointmentService.createAppointment` (`pages/car-detail/car-detail.component.ts:82`).
4. **HTTP.** `HttpClient` hace `POST /api/v1/appointments` (`services/appointment.service.ts:31`). **No hay interceptor**: esta ruta es pública y no lleva token.
5. **Proxy de desarrollo.** `ng serve` reenvía `/api` a `http://localhost:3000` (`CarWebCode/frontend/proxy.conf.json`).
6. **Express.** `express.json()` convierte el cuerpo en objeto (`CarWebCode/backend/src/server.ts:28`). El router `/api/v1` (`routes/index.ts:74`) entrega la petición a `createAppointmentRouter`, que la manda a `AppointmentController.create` (`routes/appointment.routes.ts:13`).
7. **Controlador.** `parseCreateAppointment` valida y limpia el cuerpo; si algo falla lanza `BadRequestError` (400) (`validators/appointment.ts:113`).
8. **Servicio.** `AppointmentService.create` genera un token aleatorio de 32 bytes y su hash SHA-256 con `createManageToken` (`services/appointment.service.ts:19`, `utils/manageToken.ts:12-15`).
9. **Repositorio.** `MySqlAppointmentRepository.create` abre una **transacción**, bloquea la fila del auto con `FOR UPDATE`, revisa que el cliente no tenga otra cita a la misma hora y que el auto esté `Available`, e inserta la cita (`repositories/appointment.repository.ts:56-133`).
10. **Respuesta.** El controlador responde `201` con `appointmentId` y el `manageToken` en claro (única vez que se ve). La pantalla muestra el enlace "Manage your appointment" (`car-detail.component.html:62-64`).

```mermaid
sequenceDiagram
    actor Cliente
    participant Modal as AppointmentModalComponent
    participant Det as CarDetailComponent
    participant FSvc as AppointmentService (Angular)
    participant API as Express /api/v1/appointments
    participant Ctl as AppointmentController
    participant Val as parseCreateAppointment
    participant Svc as AppointmentService (backend)
    participant Repo as MySqlAppointmentRepository
    participant DB as MySQL

    Cliente->>Modal: llena el formulario
    Modal->>Det: submitted(datos)
    Det->>FSvc: createAppointment(datos + carId)
    FSvc->>API: POST /api/v1/appointments
    API->>Ctl: create(req, res)
    Ctl->>Val: parseCreateAppointment(body)
    Val-->>Ctl: CreateAppointmentDto o error 400
    Ctl->>Svc: create(dto)
    Svc->>Svc: token aleatorio y hash SHA-256
    Svc->>Repo: create(dto, hash)
    Repo->>DB: BEGIN y SELECT car FOR UPDATE
    Repo->>DB: SELECT cita duplicada
    Repo->>DB: INSERT INTO appointments
    Repo->>DB: COMMIT
    Repo-->>Svc: appointmentId
    Svc-->>Ctl: appointmentId, status, manageToken
    Ctl-->>FSvc: 201 JSON
    FSvc-->>Det: respuesta
    Det-->>Cliente: mensaje y enlace para administrar la cita
```

El **inicio de sesión** sigue el mismo camino, pero es más corto: `LoginComponent` → `AuthService.login` → `UserService.login` → `POST /api/v1/users/login` → `loginUser` (`controllers/userController.ts:277`). Ese controlador consulta MySQL directamente, sin servicio ni repositorio. Devuelve un JWT que `AuthService` guarda en `sessionStorage` (`services/auth.service.ts:72-80`).

### Cómo se arranca el proyecto en local

| Paso | Comando o acción | Detalle |
| --- | --- | --- |
| 1. Requisitos | Node.js 22+, MySQL 8.0.16+ | XAMPP/MariaDB no sirve: el esquema usa la intercalación `utf8mb4_0900_ai_ci`, que solo existe en MySQL 8 (`README.md`). |
| 2. Base de datos | Ejecutar completos `CarWebCode/sql/schema.sql` y luego `CarWebCode/sql/seed.sql` | En Workbench, con Ctrl + Shift + Enter. `schema.sql` crea la base `carweb`. El seed crea 3 usuarios del personal; la contraseña de desarrollo está en `README.md`. Si tu base se creó con un `schema.sql` anterior, corre en orden las migraciones de `CarWebCode/sql/migrations/` (`004_…` y `005_…`); sin ellas, la compra o el login responden 500. |
| 3. Backend | `cd CarWebCode/backend`, `npm install`, copiar `.env.example` a `.env`, `npm run dev` | `npm run dev` usa `tsx --watch src/app.ts`. Debe aparecer `server running on port: 3000`. |
| 4. Frontend | `cd CarWebCode/frontend`, `npm install`, `npm start` | Abre `http://localhost:4200`. El backend debe estar encendido. |
| 5. Pruebas | `npm test` en `backend` y en `frontend` | En Windows, corre Vitest desde PowerShell con la ruta `D:\...`; desde Git Bash con `/d/...` las suites fallan. |

**Variables de entorno del backend** (archivo `CarWebCode/backend/.env`, ignorado por Git; aquí solo los nombres):

| Variable | Para qué | Dónde se lee |
| --- | --- | --- |
| `PORT` | Puerto del servidor Express | `src/app.ts:11` |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Conexión a MySQL | `src/conf/dbConnection.ts:5`, `src/conf/sequelize.connection.ts:6` |
| `JWT_SECRET` | Clave para firmar y verificar los JWT (obligatoria) | `controllers/userController.ts:345`, `middlewares/auth.middleware.ts:30` |
| `FRONTEND_ORIGIN` (opcional) | Único origen que puede leer la API desde el navegador (CORS); por defecto `http://localhost:4200` | `src/server.ts:24` |
| `FRONTEND_URL` (opcional) | Base del enlace "administrar mi cita" que va en los correos; por defecto `http://localhost:4200` | `src/utils/manageToken.ts:19` |
| `PHOTOS_FOLDER` (opcional) | Carpeta de las fotos de las ofertas; por defecto `uploads/cars` | `src/utils/photo.util.ts:6` |
| `NODE_ENV` | Con `test` (lo pone Vitest) no arranca la tarea de 72 h y se apagan los límites de peticiones | `src/app.ts:20`, `src/middlewares/rateLimit.ts:16` y `36` |
| `NODE_ENVIRONMENT` (opcional) | Si vale `dev`, Sequelize imprime el SQL | `src/conf/sequelize.connection.ts:16` |

> **Cuidado:** sin `JWT_SECRET`, `POST /users/login` responde 500 ("Internal error while logging in.") y nadie del personal puede entrar. Genera una con `node -e "console.log(require('node:crypto').randomBytes(64).toString('hex'))"` (lo explica el `README.md`) y nunca la subas a Git.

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
| MySQL | 8.0.16 o superior (`schema.sql:3`) | Base de datos | 15 tablas con llaves foráneas, CHECK, triggers y columna generada. |
| mysql2 | `^3.24.6` | Backend | Driver y *pool* de conexiones; todas las consultas SQL. |
| Sequelize | `^6.37.8` | Backend | Solo comprueba la conexión al arrancar; no hay modelos. |
| JWT (`jsonwebtoken`) | `^9.0.3` | Backend | Token de sesión del personal (8 horas). |
| bcryptjs | `^3.0.3` | Backend | Hash de contraseñas del personal. |
| helmet | `^8.3.0` | Backend | Cabeceras HTTP de seguridad en todas las respuestas. |
| express-rate-limit | `^8.7.5` | Backend | Límite de peticiones por IP en el login, las compras y las ofertas. |
| Vitest | `^5.0.5` backend, `^5.0.0` frontend | Pruebas | Pruebas del backend (192, 35 contra MySQL real) y del frontend (106); cobertura con `@vitest/coverage-v8`. |
| Supertest | `^7.3.1` | Pruebas | Simula peticiones HTTP a Express en las pruebas. |
| Git y GitHub | — | Herramienta | Control de versiones (ramas por historia de usuario y *pull requests*). |
| Postman | colección en `backend/postman/` | Herramienta | Pruebas manuales de la API (la colección local está casi vacía). |

No hay **Docker** ni **GitHub Actions** (no existen `Dockerfile` ni `.github/`). No hay **Prisma**, **Jest**, **zod**, **nodemailer**, **node-cron** ni **multer**.

#### Angular

> **En una frase:** el *framework* con el que está hecha toda la parte visual de CarWeb.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un *framework* de Google para construir aplicaciones web de una sola página (SPA) con componentes, rutas e inyección de dependencias. |
| **¿Qué hace en CarWeb?** | Dibuja las 18 rutas más el comodín (catálogo, detalle, compra, citas, portal del empleado y del gerente), valida formularios y llama a la API con `HttpClient`. |
| **¿Cómo funciona?** | 1. `main.ts` arranca `AppComponent` con `appConfig`. <br>2. `provideRouter(routes)` carga cada página bajo demanda (`loadComponent`). <br>3. Las páginas guardan su estado en *signals* y piden datos con `rxResource`. <br>4. Al cambiar un signal, Angular vuelve a dibujar solo lo necesario. |
| **¿Dónde y cómo se utiliza?** | Configuración en `CarWebCode/frontend/src/app/app.config.ts:11-20`, rutas en `app.routes.ts:5-123`, páginas en `src/app/pages/`, componentes en `src/app/components/`. |
| **¿Qué pasa si se borra?** | Quitar `@angular/*` de `package.json`: `npm install` deja fuera el *framework* y `ng build` falla en cada `import`. Sin Angular no existe ninguna pantalla; la API seguiría funcionando sola. |
| **¿Cómo se haría en otra tecnología?** | Con HTML y JavaScript puro usando `fetch`; habría que escribir a mano el enrutado y el redibujado. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/app.config.ts (líneas 11–20)
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideClientHydration(),
    provideHttpClient(withFetch()),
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
| **¿Qué hace en CarWeb?** | Todo el backend y el frontend están en TypeScript. Las interfaces (DTO) fijan la forma de cada respuesta de la API. |
| **¿Cómo funciona?** | El compilador revisa los tipos con reglas estrictas (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` en `backend/tsconfig.json`). En desarrollo, `tsx` ejecuta el `.ts` directamente; `npm run build` genera JavaScript en `dist/`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/tsconfig.json`, `CarWebCode/frontend/tsconfig.json`; tipos de la API en `backend/src/dtos/` y `frontend/src/app/models/`. |
| **¿Qué pasa si se borra?** | Sin `typescript` no compila `npm run build` ni `ng build`. Si se quitan los tipos y se deja JS, la app puede correr, pero se pierde la detección de errores como campos mal escritos. |
| **¿Cómo se haría en otra tecnología?** | JavaScript puro, documentando los tipos con comentarios JSDoc. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/dtos/cars/CarDto.ts (líneas 4–12)
export interface CarSummaryDto {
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
| **¿Dónde y cómo se utiliza?** | `CarWebCode/frontend/src/app/app.routes.server.ts:3-76`, `src/server.ts:12-68`, `src/main.server.ts`, `angular.json` (`"outputMode": "server"`). |
| **¿Qué pasa si se borra?** | Quitar `@angular/ssr`: falla la compilación de `server.ts` y `app.config.server.ts`. Si además se quita la configuración de `angular.json`, la app sigue igual como SPA, pero la portada ya no llega prerenderizada. |
| **¿Cómo se haría en otra tecnología?** | Sin SSR: una SPA pura servida como archivos estáticos (`ng new --ssr=false`). |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/app.routes.server.ts (líneas 3–13 y 72–75)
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
| **¿Qué hace en CarWeb?** | Ejecuta el servidor de la API, la tarea programada de reservas y el servidor SSR de Angular. También provee `node:crypto` (tokens y hash) y `node:fs/promises` (guardar fotos). |
| **¿Cómo funciona?** | Un solo hilo con un ciclo de eventos: mientras espera a MySQL, atiende otras peticiones. Por eso todo el código usa `async/await`. |
| **¿Dónde y cómo se utiliza?** | Punto de entrada `CarWebCode/backend/src/app.ts:13-29`; scripts en `backend/package.json` (`dev`, `start`, `build`). |
| **¿Qué pasa si se borra?** | Sin Node.js no se puede instalar dependencias ni arrancar backend ni frontend. |
| **¿Cómo se haría en otra tecnología?** | Con Python ejecutando un servidor Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/app.ts (líneas 13–27)
async function main() {
  try {
    await sequelizeConnection.connect();
    const server = new Server({ port, routes: AppRoutes.router });
    server.start();
    // Releases trade reservations older than 72 hours, every 5 minutes (never while testing).
    if (process.env["NODE_ENV"] !== "test") {
      startReservationExpiryJob(new MySqlTradeRepository(pool));
    }
  } catch (e) {
  // ...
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
| **¿Qué hace en CarWeb?** | Expone los 40 *endpoints* bajo `/api/v1`, agrega cabeceras de seguridad (`helmet`), aplica CORS, convierte el JSON del cuerpo y maneja errores. En el frontend sirve la app compilada (SSR). |
| **¿Cómo funciona?** | 1. Cada `use()` agrega un *middleware* en orden: primero `helmet` y CORS, para que también los errores lleven sus cabeceras. <br>2. `/api/v1/sale-offers` acepta cuerpos de hasta 70 MB (de 3 a 10 fotos en base64); el resto, el límite por defecto (100 KB). <br>3. Si ninguna ruta coincide, responde `notFoundHandler`. <br>4. En Express 5, si un controlador `async` lanza un error, este llega solo a `errorHandler`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/server.ts:14-39`, rutas en `src/routes/*.ts`, servidor SSR en `frontend/src/server.ts`. |
| **¿Qué pasa si se borra?** | Quitar `express`: falla el `import` en `server.ts` y en todas las rutas; el backend no arranca. Sin `express.json()`, `req.body` llega vacío y todas las validaciones responden 400. |
| **¿Cómo se haría en otra tecnología?** | Con Flask (Python); cambiar Express obliga a reescribir rutas, *middleware* y pruebas con Supertest. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/server.ts (líneas 18–32)
    constructor(options:serverOptions) {
        this.port = options.port;
        // ...
        this.server.use(helmet());
        this.server.use(cors({ origin: process.env["FRONTEND_ORIGIN"] || DEFAULT_FRONTEND_ORIGIN }));
        // ...
        this.server.use('/api/v1/sale-offers', express.json({ limit: '70mb' }));
        this.server.use(express.json());
        this.server.use('/api/v1', options.routes);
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
| **¿Qué hace en CarWeb?** | Guarda personal, autos, refacciones, citas, pruebas, operaciones, documentos y bitácoras en 15 tablas. Muchas reglas de negocio viven aquí (CHECK, UNIQUE, triggers). |
| **¿Cómo funciona?** | 1. `schema.sql` crea la base con motor InnoDB (soporta transacciones y llaves foráneas). <br>2. El backend abre un *pool* de hasta 10 conexiones con `mysql2/promise`. <br>3. Cada consulta usa `?` como marcador y los valores van aparte (consulta parametrizada). <br>4. No hay ORM real: Sequelize solo comprueba la conexión. |
| **¿Dónde y cómo se utiliza?** | Esquema en `CarWebCode/sql/schema.sql`, datos de prueba en `seed.sql`, *pool* en `backend/src/conf/dbConnection.ts:7-20`, consultas en `repositories/` y en varios `controllers/`. |
| **¿Qué pasa si se borra?** | Sin MySQL encendido, `sequelizeConnection.connect()` falla y `app.ts` termina el proceso con código 1. Si falta una tabla, el *endpoint* que la usa responde 500. |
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
| **¿Cómo funciona?** | 1. `loginUser` firma el token con `JWT_SECRET`. <br>2. `AuthService` lo guarda en `sessionStorage`. <br>3. Cada servicio de Angular lo agrega a mano en la cabecera. <br>4. `authenticateToken` lo verifica y llena `req.auth`. |
| **¿Dónde y cómo se utiliza?** | Firma: `backend/src/controllers/userController.ts:351-360`. Verificación: `middlewares/auth.middleware.ts:39-58`. Envío: `frontend/src/app/services/appointment.service.ts:81-83` (y en los demás servicios). |
| **¿Qué pasa si se borra?** | Sin `jsonwebtoken` falla el `import` y el backend no arranca. Sin el middleware, todas las rutas del personal quedarían abiertas a cualquiera (fallo silencioso grave). |
| **¿Cómo se haría en otra tecnología?** | Con sesión en el servidor (`express-session`) y una cookie `httpOnly`; habría que cambiar el *middleware* y quitar la cabecera manual en Angular. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/controllers/userController.ts (líneas 351–360)
    const token = jwt.sign(
      {
        role: role
      },
      secret,
      {
        subject: String(user.staff_id),
        expiresIn: "8h"
      }
    );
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

> **En una frase:** la herramienta que ejecuta las pruebas automáticas del backend y del frontend.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un *framework* de pruebas para JavaScript/TypeScript compatible con la API de Jest (`describe`, `it`, `expect`, `vi.mock`). |
| **¿Qué hace en CarWeb?** | Corre 192 pruebas del backend (18 archivos) y 106 del frontend (24 archivos). Permite reemplazar la base de datos por *mocks* o, en el Flujo 4, usar una base MySQL de prueba real. |
| **¿Cómo funciona?** | Busca archivos `*.test.ts` (backend) o `*.spec.ts` (frontend), los ejecuta y compara resultados con `expect`. En el frontend lo lanza el *builder* `@angular/build:unit-test` con `jsdom` como navegador simulado. |
| **¿Dónde y cómo se utiliza?** | `npm test` en `CarWebCode/backend` (`vitest run`) y en `CarWebCode/frontend` (`ng test`). Pruebas en `backend/tests/` y junto a cada componente (`*.spec.ts`). |
| **¿Qué pasa si se borra?** | Quitar `vitest`: `npm test` falla con "command not found" y ninguna prueba corre. La app sigue funcionando, pero se pierde la red de seguridad. |
| **¿Cómo se haría en otra tecnología?** | Con `pytest` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/tests/carFilters.test.ts (líneas 1–9)
import { describe, expect, it } from "vitest";
import { buildCatalogCondition, escapeLike } from "../src/repositories/carFilters.js";

const BASE = "c.status = ? AND c.inventory_status = 'In stock' AND c.sale_price IS NOT NULL";

describe("buildCatalogCondition", () => {
  it("only lists available cars in stock with a price when there are no filters", () => {
    expect(buildCatalogCondition({})).toEqual({ where: BASE, params: ["Available"] });
  });
```

**Alternativa básica (pytest):**

```python
from car_filters import build_catalog_condition

BASE = "c.status = ? AND c.inventory_status = 'In stock' AND c.sale_price IS NOT NULL"

def test_without_filters_lists_only_available_cars():
    assert build_catalog_condition({}) == {"where": BASE, "params": ["Available"]}
```

---

## 4. Arquitectura

CarWeb es una aplicación **cliente-servidor**: Angular (cliente) habla con una API REST en Express (servidor) que guarda todo en MySQL. El backend es un **monolito modular en capas**: un solo proceso, dividido por módulos del negocio y, dentro de cada módulo, por capas.

### Qué arquitectura usa y dónde se ve en el código

| Estilo | Qué significa | Dónde se ve en CarWeb |
| --- | --- | --- |
| Cliente-servidor | El navegador pide, el servidor responde JSON. | Angular llama a `/api/v1/...` (`frontend/src/environments/environment.ts:4`); Express responde en `backend/src/server.ts:29`. |
| Monolito modular | Un solo backend, pero separado por módulos del negocio. | `backend/src/routes/index.ts:40-105` monta los módulos: `/cars`, `/users`, `/appointments`, `/sale-offers`, `/test-drives`, `/spare-parts`, `/manager/data`. |
| Capas | Cada capa solo llama a la de abajo: rutas → controlador → servicio → repositorio → base. | Módulo de catálogo: `car.routes.ts` → `car.controller.ts` → `car.service.ts` → `car.repository.ts` → `pool`. |
| MVC | Modelo (datos), Vista (pantalla), Controlador (recibe la petición). | Modelo: `dtos/`, `repositories/` y las tablas. Vista: componentes de Angular. Controlador: `backend/src/controllers/`. |
| Inyección de dependencias | Cada clase recibe sus dependencias por el constructor. | Backend: armado manual en `routes/index.ts:62` (`new CarController(new CarService(new MySqlCarRepository(pool)))`). Frontend: `inject(HttpClient)` en cada servicio. |

**Dos estilos conviven en el backend.** Los módulos de catálogo, citas del personal, pruebas de manejo, refacciones y todo el Flujo 4 (precios, compras, ofertas y operaciones) usan las capas completas. Los módulos de inventario (`Cars.Controller.ts`), cita del cliente (`Appointments.controller.ts`), cambio de precio pedido (`SaleOffersController.updateListingPrice`) y usuarios (`userController.ts`) ponen el SQL **dentro del controlador**, sin servicio ni repositorio. Conviene decirlo si preguntan: funciona, pero esos módulos son más difíciles de probar sin *mocks* de `pool`. El Flujo 4 también muestra el camino para unificarlos: `withTransaction` y servicios que reciben el repositorio por constructor.

```mermaid
flowchart TB
    subgraph Navegador["Frontend Angular (localhost:4200)"]
        P["Páginas<br/>pages/"] --> C["Componentes<br/>components/"]
        P --> S["Servicios Angular<br/>services/"]
        G["Guards<br/>guards/"] --> A["AuthService"]
        S --> H["HttpClient"]
    end
    H -- "HTTP JSON /api/v1 (proxy)" --> R
    subgraph Servidor["Backend Express (localhost:3000)"]
        R["Rutas<br/>routes/"] --> M["Middleware<br/>auth y errores"]
        M --> CT["Controladores<br/>controllers/"]
        CT --> V["Validadores<br/>validators/"]
        CT --> SV["Servicios<br/>services/"]
        SV --> RP["Repositorios<br/>repositories/"]
        CT -. "módulos sin capa de servicio" .-> POOL
        RP --> POOL["Pool mysql2<br/>conf/dbConnection.ts"]
        J["Tarea programada<br/>jobs/"] --> RP
    end
    POOL --> DB[("MySQL 8<br/>base carweb")]
```

### Árbol de carpetas (3 niveles)

```text
CarWeb_repository/
├── README.md                      Cómo instalar y arrancar todo
├── Documentation/                 Documentación del equipo
│   ├── Info.md                    Bitácora de cambios (qué, uso y porqué)
│   ├── Tecnical_Data/             Arquitectura, seguridad y tecnologías planeadas
│   ├── UserStories/               Historias de usuario (User, Employee, Manager)
│   └── Entity-relationship_model/ Diagrama entidad-relación (PNG)
├── docs/
│   └── GUIA_DE_ESTUDIO.md         Esta guía
└── CarWebCode/
    ├── sql/                       schema.sql, seed.sql, queries.sql, checks.sql y migrations/
    ├── backend/                   API REST en Express + TypeScript
    │   ├── src/                   Código del servidor (ver tabla siguiente)
    │   ├── tests/                 18 archivos de pruebas Vitest (y support/ para la base de prueba)
    │   └── postman/               Colección y entorno de Postman
    └── frontend/                  Aplicación Angular
        ├── src/                   main.ts, server.ts (SSR), styles.css, app/
        └── public/                favicon.svg
```

| Carpeta del backend (`CarWebCode/backend/src/`) | Para qué sirve |
| --- | --- |
| `conf/` | Conexiones: *pool* de mysql2 y Sequelize. |
| `config/` | Reglas de precios que el equipo ajusta con el cliente (`pricing.ts`). |
| `constants/` | Valores fijos, como los estados de un auto (`carStatus.ts`). |
| `routes/` | Asocia método + ruta con su controlador y sus *middleware*. |
| `middlewares/` | Autenticación, autorización, límite de peticiones y manejo de errores. |
| `controllers/` | Leen `req`, llaman al validador y al servicio, y escriben `res`. |
| `validators/` | Revisan y limpian los datos que llegan del cliente. |
| `dtos/` | Interfaces TypeScript con la forma de los datos (DTO). |
| `services/` | Reglas de negocio que no son SQL, el motor de precios y la cola de correos. |
| `repositories/` | Todo el SQL de un módulo, detrás de una interfaz. |
| `errors/` | Clases `HttpError` con su código HTTP (400, 404, 409, 413, 422, 503). |
| `jobs/` | Tareas programadas (liberar reservas vencidas). |
| `utils/` | Utilidades: fotos, token del enlace, horarios, transacciones y log. |

| Carpeta del frontend (`CarWebCode/frontend/src/app/`) | Para qué sirve |
| --- | --- |
| `pages/` | Una carpeta por pantalla (18 páginas). |
| `components/` | Piezas reutilizables: encabezados, buscador, tarjeta de auto, modal de cita, desglose de precio. |
| `services/` | Llamadas a la API y sesión (`AuthService`). |
| `guards/` | Bloquean rutas del personal si no hay sesión con el rol correcto. |
| `models/` | Interfaces de los datos que devuelve la API. |
| `directives/` | `ImgFallbackDirective`: cambia una foto rota por un dibujo genérico. |
| `utils/` | Fechas (`datetime.ts`) y mensajes de error (`http-error.ts`). |

### Reglas de dependencia

| Capa | Puede llamar a | No debe llamar a |
| --- | --- | --- |
| Ruta | Middleware y controlador | Servicio, repositorio, base |
| Controlador | Validador y servicio | SQL directo (regla que 4 controladores rompen, ver arriba) |
| Servicio | Repositorio (por su **interfaz**) y clases de error | `req`, `res`, SQL |
| Repositorio | `Pool` de mysql2 | Express, `req`, `res` |
| Componente Angular | Servicios Angular | `HttpClient` directo, `fetch` |

Ejemplo que respeta las reglas: `CarService` no sabe que existe MySQL; recibe cualquier objeto que cumpla la interfaz `CarRepository`. Por eso la prueba `tests/cars.test.ts` le pasa un repositorio falso en memoria.

```ts
// CarWebCode/backend/src/services/car.service.ts (líneas 9–14)
export class CarService {
  constructor(private readonly repository: CarRepository) {}

  async listAvailable(page: number, filters: CarFilters = {}): Promise<PaginatedDto<CarSummaryDto>> {
    const offset = (page - 1) * CATALOG_PAGE_SIZE;
    const { rows, total } = await this.repository.findAvailable(filters, CATALOG_PAGE_SIZE, offset);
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
| **¿Qué hace en CarWeb?** | Define los 40 *endpoints* y qué rol necesita cada uno. `routes/index.ts` es la "raíz de composición": crea controladores, servicios y repositorios y los conecta. |
| **¿Cómo funciona?** | Express prueba las rutas en el orden en que se montaron. Por eso `CarsRoutes` (rutas fijas como `/getAllCars`) se monta antes que el catálogo (`/:id`), para que `getAllCars` no se tome como un id (`routes/index.ts:57-63`). Dos routers comparten `/appointments`: si el primero no coincide, pasa al segundo. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/routes/` (12 archivos); se monta en `server.ts:29` bajo `/api/v1`. |
| **¿Qué pasa si se borra?** | Borrar un archivo de rutas: falla el `import` en `index.ts` y no arranca el backend. Borrar una línea: ese *endpoint* responde 404 `Route not found`. Si se invierte el orden de `/cars`, `GET /cars/getAllCars` caería en el catálogo y respondería 400 (id inválido). |
| **¿Cómo se haría en otra tecnología?** | Con *blueprints* de Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/routes/Cars.routes.ts (líneas 8–17)
// Inventory changes are for managers only (RegisterAndUpdateInventory).
const managerOnly = [authenticateToken, requireManager];

router.get('/getAllCars', ...managerOnly, carsController.getAllCars);
router.get('/getCarsById/:id', ...managerOnly, carsController.getCarsById);
router.post("/createCar", ...managerOnly, carsController.createCar);
router.put('/updateCar/:id', ...managerOnly, carsController.updateCar);
router.patch('/updatePrice/:id', ...managerOnly, carsController.updatePrice);
router.delete('/deleteCar/:id', ...managerOnly, carsController.deleteCar);
router.get('/filterCars', carsController.filterCars);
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
| **¿Qué hace en CarWeb?** | `authenticateToken` verifica el JWT, `requireManager` y `requireStaff` revisan el rol, `notFoundHandler` responde 404 y `errorHandler` convierte errores en JSON. |
| **¿Cómo funciona?** | Se encadenan en la ruta: `authenticateToken, requireManager, controlador`. Si uno responde (401 o 403), los siguientes no se ejecutan. El manejador de errores se reconoce porque tiene 4 parámetros. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/middlewares/auth.middleware.ts` y `errorHandler.ts`; se usan en todos los archivos de `routes/` y en `server.ts:30-31`. |
| **¿Qué pasa si se borra?** | Ver fichas de la [sección 8](#81-middleware-y-errores). Resumen: sin ellos, las rutas del personal quedan abiertas y los errores salen como HTML de Express. |
| **¿Cómo se haría en otra tecnología?** | Con decoradores o `before_request` en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/routes/userRoutes.ts (líneas 16–22)
router.post("/login", createLoginLimiter(), loginUser);
router.get("/", authenticateToken, requireManager, listStaff);
router.post("/", authenticateToken, requireManager, registerStaff);
router.put("/:id", authenticateToken, requireManager, updateStaff);
router.delete("/:id", authenticateToken, requireManager, deleteStaff);
router.get("/me/profile", authenticateToken, requireStaff, getOwnStaff);
router.put("/me/profile", authenticateToken, requireStaff, updateOwnStaff);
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
| **¿Qué hace en CarWeb?** | 12 archivos en `controllers/` (uno, `ocupocontras.ts`, es un script suelto que imprime un hash). Los "delgados" (`car.controller.ts`, `appointment.controller.ts`, `testDrive.controller.ts`, `sparePart.controller.ts`, `purchaseRequest.controller.ts`, `trade.controller.ts` y casi todo `SaleOffers.controller.ts`) solo validan y llaman al servicio. Los "gruesos" (`Cars.Controller.ts`, `Appointments.controller.ts`, `userController.ts` y `SaleOffersController.updateListingPrice`) además ejecutan el SQL. |
| **¿Cómo funciona?** | Los delgados son funciones flecha (`list = async (req, res) => {...}`) para conservar `this`. No usan `try/catch`: si el validador o el servicio lanza un `HttpError`, Express 5 lo pasa a `errorHandler`. Los gruesos atrapan sus propios errores y responden `{ message }`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/controllers/`; se instancian en `routes/index.ts` o dentro de cada archivo de rutas. |
| **¿Qué pasa si se borra?** | Falla el `import` en su archivo de rutas y el backend no arranca. |
| **¿Cómo se haría en otra tecnología?** | Con una función de vista en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/controllers/car.controller.ts (líneas 5–19)
export class CarController {
  constructor(private readonly service: CarService) {}

  // GET /cars?page=1&search=toyota&brand=Toyota&model=Corolla (all optional)
  list = async (req: Request, res: Response) => {
    const page = parsePage(req.query["page"]);
    const filters = parseCarFilters(req.query);
    res.json(await this.service.listAvailable(page, filters));
  };
  // ...
}
```

**Alternativa básica (Flask):**

```python
from flask import request, jsonify
from validators import parse_page, parse_car_filters
from services import car_service

@app.get("/api/v1/cars")
def list_cars():
    page = parse_page(request.args.get("page"))
    filters = parse_car_filters(request.args)
    return jsonify(car_service.list_available(page, filters))
```

#### Capa de validadores y DTO (los "modelos")

> **En una frase:** funciones que revisan los datos de entrada e interfaces que describen la forma de los datos.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un validador revisa tipos, formatos y límites. Un DTO (*Data Transfer Object*) es la forma que tienen los datos al pasar entre capas. |
| **¿Qué hace en CarWeb?** | 8 archivos de validación escritos a mano (`user.ts` está vacío) (no se usa zod; `express-validator` está instalado, pero su único archivo, `cars.validators.ts`, no lo importa nadie). Devuelven datos limpios (con `trim`, números, fechas normalizadas) o lanzan `BadRequestError`. |
| **¿Cómo funciona?** | Hay dos estilos: los de `validators/appointment.ts`, `car.ts`, `testDrive.ts` y `sparePart.ts` **lanzan** `BadRequestError`. Los de `inventoryCar.ts` y `carOffer.ts` **devuelven** el mensaje de error como `string` y el controlador responde 400. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/validators/`, `src/dtos/`; los llaman los controladores al inicio. |
| **¿Qué pasa si se borra?** | Falla el `import` del controlador. Si se deja de llamar al validador, llegan datos sucios a MySQL: algunos los frena un CHECK (error 500 en vez de 400) y otros pasan, como citas en domingo. |
| **¿Cómo se haría en otra tecnología?** | Con `pydantic` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/validators/car.ts (líneas 6–17)
function parsePositiveInt(value: unknown, field: string): number {
  if (typeof value !== "string" || !POSITIVE_INT.test(value)) {
    throw new BadRequestError(`${field} must be a positive integer`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new BadRequestError(`${field} is too large`);
  return parsed;
}

export function parsePage(value: unknown): number {
  return value === undefined ? 1 : parsePositiveInt(value, "page");
}
```

**Alternativa básica (pydantic):**

```python
from pydantic import BaseModel, Field

class CarQuery(BaseModel):
    page: int = Field(default=1, gt=0)
    search: str | None = Field(default=None, max_length=100)
    brand: str | None = Field(default=None, max_length=100)
    model: str | None = Field(default=None, max_length=100)

# CarQuery(**request.args) lanza ValidationError si algo no cumple
```

#### Capa de servicios (backend)

> **En una frase:** donde viven las reglas de negocio que no son SQL.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una clase que implementa casos de uso ("agendar cita", "listar catálogo") usando uno o más repositorios. |
| **¿Qué hace en CarWeb?** | 11 archivos. Servicios de los primeros flujos: `CarService` (paginación y `isAvailable`), `AppointmentService` (token y motivo obligatorio al rechazar), `TestDriveService` (traduce fallas a 404 o 409) y `SparePartService`. Del Flujo 4: `PricingService` (cotiza y estima con el motor puro `pricing.engine.ts`), `PurchaseRequestService`, `SaleOfferService`, `TradeService`, `ManagerAlertService` y la cola de correos `mailer.ts`. |
| **¿Cómo funciona?** | El repositorio indica la falla con un código (`"CAR_NOT_FOUND"` o `{ ok: false, reason }`) y el servicio la convierte en `NotFoundError` o `ConflictError`. Así el repositorio no sabe nada de HTTP. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/services/`; se crean en `routes/index.ts`. |
| **¿Qué pasa si se borra?** | Falla el `import` en `routes/index.ts`. Si se salta la capa, los errores del repositorio llegarían como 500 genéricos en vez de 404 o 409. |
| **¿Cómo se haría en otra tecnología?** | Con una clase de servicio en Python que recibe el repositorio en su constructor. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/testDrive.service.ts (líneas 22–30)
  async schedule(input: ScheduleTestDriveDto): Promise<TestDriveDto> {
    const result = await this.repository.scheduleIfFree(input);
    if (result.ok) return result.testDrive;
    if (result.reason === "overlap") {
      const { scheduleStart, scheduleEnd } = result.overlapping;
      throw new ConflictError(`The car already has a test drive from ${scheduleStart} to ${scheduleEnd}`);
    }
    throw FAILURES[result.reason]();
  }
```

**Alternativa básica (Python):**

```python
class TestDriveService:
    def __init__(self, repository):
        self.repository = repository

    def schedule(self, data):
        result = self.repository.schedule_if_free(data)
        if result["ok"]:
            return result["test_drive"]
        if result["reason"] == "overlap":
            raise ConflictError("The car already has a test drive at that time")
        raise NotFoundError(result["reason"])
```

#### Capa de repositorios (patrón repositorio)

> **En una frase:** la única capa que escribe SQL, escondida detrás de una interfaz.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un patrón de diseño: una interfaz con operaciones del dominio (`findById`, `create`) y una clase que las implementa contra una base concreta. |
| **¿Qué hace en CarWeb?** | 6 repositorios. Casi todos tienen la forma `interface XRepository` + `class MySqlXRepository implements XRepository`; `PricingRepository` es una clase sin interfaz, y los servicios del Flujo 4 piden solo los métodos que usan con `Pick<MySqlTradeRepository, ...>`. Reciben el `Pool` por constructor y convierten columnas `snake_case` a `camelCase`. Los métodos que corren dentro de una transacción reciben la conexión (`conn`). |
| **¿Cómo funciona?** | 1. Ejecuta SQL parametrizado con `this.db.query` o `execute`. <br>2. Si necesita varias sentencias atómicas, pide una conexión (`getConnection`), abre transacción y hace `commit` o `rollback`. <br>3. Siempre libera la conexión en `finally`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/repositories/`; los usan los servicios y la tarea programada. |
| **¿Qué pasa si se borra?** | Falla el `import` del servicio. Si se olvida el `release()`, el *pool* de 10 conexiones se agota y el backend se queda colgado sin error visible. |
| **¿Cómo se haría en otra tecnología?** | Una clase en Python con `sqlite3` o un ORM como SQLAlchemy. |

| Repositorio | Archivo | Tablas | Operaciones |
| --- | --- | --- | --- |
| `MySqlCarRepository` | `repositories/car.repository.ts` | `cars` | `findAvailable`, `findById` |
| `MySqlAppointmentRepository` | `repositories/appointment.repository.ts` | `appointments`, `cars`, `staff` | `create`, `listAll`, `updateStatus`, `reschedule` |
| `MySqlTestDriveRepository` | `repositories/testDrive.repository.ts` | `test_drives`, `cars`, `staff`, `appointments` | `scheduleIfFree`, `listPendingAppointments`, `listUpcoming` |
| `MySqlSparePartRepository` | `repositories/sparePart.repository.ts` | `spare_parts`, `cars`, `stock_movements` | `findAvailable`, `findById`, `create`, `createStockMovement` |
| `MySqlTradeRepository` | `repositories/trade.repository.ts` | `trades`, `cars`, `appointments`, `documents`, `staff`, `notifications`, `trade_logs`, `appointment_logs`, `spare_parts` | `reserveCar`, `pickEmployee`, `insertTrade`, `insertDocuments`, `findTradeDetails`, `releaseExpiredReservations` y más; también exporta `cancelLinkedTrade` |
| `PricingRepository` | `repositories/pricing.repository.ts` | `cars`, `price_breakdowns`, `staff`, `notifications` | `findCarForQuote`, `referenceBasePrice`, `saveBreakdown`, `managers` |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/repositories/car.repository.ts (líneas 7–14 y 55–56)
export interface CarRepository {
  findAvailable(
    filters: CarFilters,
    limit: number,
    offset: number,
  ): Promise<{ rows: CarSummaryDto[]; total: number }>;
  findById(id: number): Promise<CarDetailRecord | null>;
}
// ...
export class MySqlCarRepository implements CarRepository {
  constructor(private readonly db: Pool) {}
```

**Alternativa básica (Python + sqlite3):**

```python
class SqliteCarRepository:
    def __init__(self, db):
        self.db = db

    def find_by_id(self, car_id):
        row = self.db.execute(
            "SELECT car_id, brand, model, sale_price FROM cars WHERE car_id = ?",
            (car_id,),
        ).fetchone()
        return None if row is None else {"id": row[0], "brand": row[1],
                                          "model": row[2], "price": row[3]}
```

#### Clases de error HTTP

> **En una frase:** errores que ya saben con qué código HTTP deben responder.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Subclases de `Error` que guardan un `status` HTTP. |
| **¿Qué hace en CarWeb?** | `BadRequestError` (400), `NotFoundError` (404) y `ConflictError` (409) se lanzan en validadores y servicios; `errorHandler` las convierte en `{ error: mensaje }`. |
| **¿Cómo funciona?** | `HttpError` recibe `status` y mensaje. Las subclases fijan el `status`. `errorHandler` pregunta `err instanceof HttpError`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/errors/HttpError.ts:1-27`; se importa en validadores, servicios y `sparePart.controller.ts`. |
| **¿Qué pasa si se borra?** | Falla el `import` en 11 archivos. Si se lanzan `Error` normales, todo error de validación llegaría como 500. |
| **¿Cómo se haría en otra tecnología?** | Con `werkzeug.exceptions` en Flask (`BadRequest`, `NotFound`, `Conflict`). |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/errors/HttpError.ts (líneas 1–15)
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}
export class BadRequestError extends HttpError {
  constructor(message: string) {
    // ...
```

**Alternativa básica (Flask/werkzeug):**

```python
from werkzeug.exceptions import BadRequest, NotFound, Conflict, HTTPException
from flask import jsonify

def parse_page(value):
    if value is not None and not value.isdigit():
        raise BadRequest("page must be a positive integer")
    return int(value or 1)

@app.errorhandler(HTTPException)
def http_error(error):
    return jsonify({"error": error.description}), error.code
```

#### Componentes de Angular (páginas y componentes de presentación)

> **En una frase:** cada pieza de pantalla, con su HTML, su lógica y su estado.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una clase con `@Component` que une una plantilla HTML con datos y eventos. En Angular 22 son *standalone*: declaran sus `imports`. |
| **¿Qué hace en CarWeb?** | 18 páginas en `pages/` y 10 componentes en `components/`. Las páginas piden datos; los componentes de presentación (`CarCardComponent`, `ButtonComponent`) solo reciben `input()` y emiten `output()`. |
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
    // ...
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
| **¿Qué hace en CarWeb?** | 12 servicios: `AuthService` (sesión), `UserService`, `CarService`, `InventoryService`, `AppointmentService`, `SaleOfferService`, `TestDriveService`, `SparePartService`, `ManagerDataService`, `PricingService` (cotización), `PurchaseRequestService` (horarios y compra) y `TradeRequestService` (ver y cancelar la solicitud). |
| **¿Cómo funciona?** | Cada método devuelve un `Observable` de `HttpClient`. Los que necesitan sesión arman a mano la cabecera `Authorization: Bearer <token>`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/frontend/src/app/services/`; los usan páginas y *guards*. |
| **¿Qué pasa si se borra?** | Error de compilación en cada página que lo inyecta. |
| **¿Cómo se haría en otra tecnología?** | Un módulo de JavaScript con funciones `async` que usan `fetch`. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/services/inventory.service.ts (líneas 14–24 y 47–49)
export class InventoryService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = `${environment.apiUrl}/cars`;
  list(includeOutOfStock = false): Observable<InventoryCar[]> {
    return this.http.get<InventoryCar[]>(`${this.baseUrl}/getAllCars`, {
      headers: this.headers(),
      params: includeOutOfStock ? { includeOutOfStock: 'true' } : {},
    });
  }
  // ...
  // ...
```

**Alternativa básica (módulo JavaScript):**

```js
// inventory.js
const token = () => sessionStorage.getItem('carweb.token') ?? '';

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
| **¿Qué hace en CarWeb?** | `employeeGuard` deja pasar a empleados **y gerentes**; `managerGuard` exige rol `manager` **y** un token guardado. Si no, mandan a `/login`. |
| **¿Cómo funciona?** | Lee los *signals* de `AuthService`, que a su vez se restauran de `sessionStorage`. Es solo una protección de **experiencia de usuario**: la seguridad real la pone el backend con `authenticateToken` y `requireManager`. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/frontend/src/app/guards/employee.guard.ts:6-9`, `manager.guard.ts:5-12`; en `canActivate` de `app.routes.ts`. |
| **¿Qué pasa si se borra?** | Cualquiera podría abrir `/manager/inventory`; vería la pantalla, pero la API respondería 401 y no cargaría datos. |
| **¿Cómo se haría en otra tecnología?** | Con un `if` al inicio de la página que redirige con `location.href`. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/guards/manager.guard.ts (líneas 5–12)
export const managerGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.isManager() && !!auth.token()
    ? true
    : router.createUrlTree(['/login']);
};
```

**Alternativa básica (JavaScript):**

```js
const user = JSON.parse(sessionStorage.getItem('carweb.user') ?? 'null');
const token = sessionStorage.getItem('carweb.token');
if (user?.role !== 'manager' || !token) {
  location.href = '/login';
}
```

#### Interceptor HTTP (no existe en CarWeb)

> **En una frase:** una función que podría agregar el token a todas las peticiones en un solo lugar; CarWeb no la tiene.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | En Angular, un `HttpInterceptorFn` que se ejecuta en cada petición de `HttpClient` y puede modificarla (por ejemplo, agregar cabeceras). |
| **¿Qué hace en CarWeb?** | **Nada: no hay ningún interceptor.** Cada servicio repite su propio método `headers()` o `authHeaders()`. `UserService` y `ManagerDataService` leen el token directo de `sessionStorage`; los demás usan `AuthService.token()`. |
| **¿Cómo funciona?** | Se registraría con `provideHttpClient(withFetch(), withInterceptors([authInterceptor]))` en `app.config.ts:16`. |
| **¿Dónde y cómo se utiliza?** | No aparece. La lógica equivalente está duplicada en `services/appointment.service.ts:81`, `inventory.service.ts:47`, `spare-part.service.ts:43`, `user.service.ts:62`, `manager-data.service.ts:15` y `test-drive.service.ts:38`. |
| **¿Qué pasa si se borra?** | No aplica. Si se agregara, se podrían borrar los 5 métodos duplicados. |
| **¿Cómo se haría en otra tecnología?** | Con una función `apiFetch` que envuelve `fetch` y agrega la cabecera. |

**En el código de CarWeb (lo que hay en su lugar):**

```ts
// CarWebCode/frontend/src/app/services/user.service.ts (líneas 62–69)
  private authHeaders(): HttpHeaders {
    const token = isPlatformBrowser(this.platformId)
      ? sessionStorage.getItem('carweb.token')
      : null;
    return new HttpHeaders({
      Authorization: `Bearer ${token ?? ''}`,
    });
  }
```

**Alternativa básica (envoltura de `fetch`):**

```js
export function apiFetch(url, options = {}) {
  const token = sessionStorage.getItem('carweb.token');
  const headers = { ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(url, { ...options, headers });
}
// apiFetch('/api/v1/users')
```

---

## 5. Base de datos

La base `carweb` tiene **15 tablas** (no 12, como dice el `README.md`). Muchas reglas de negocio se aplican en la propia base: si el código se equivoca, MySQL rechaza el dato.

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
| `stock_movements` (121) | Bitácora de entradas y salidas | `car_id` o `spare_part_id`, `manager_id`, `movement_type`, `reason` | `cars`, `spare_parts`, `staff` | `CHECK` exactamente un artículo, `manager_role = 'Manager'`, llave compuesta a `staff(staff_id, role)`, **triggers que impiden UPDATE y DELETE** | Solo lectura funciona en la base; el INSERT del código usa columnas inexistentes (bug, ver 6.2) |
| `appointments` (155) | Citas; **único lugar con datos del cliente** | `client_name`, `client_email`, `manage_token_hash`, `appointment_type`, `appointment_datetime`, `status` | `staff`, `cars`, pruebas, operaciones, bitácora | `UNIQUE(manage_token_hash)`, `UNIQUE(client_email, appointment_datetime)`, 4 tipos y 6 estados ENUM | Sí |
| `test_drives` (200) | Pruebas de manejo | `appointment_id`, `employee_id`, `car_id`, `schedule_start`, `schedule_end` | `appointments` (1 a 1), `staff`, `cars` | `UNIQUE(appointment_id)`, `CHECK end > start`, índice `(car_id, schedule_start)` | Sí |
| `inspections` (234) | Inspecciones mecánicas y de carrocería | `car_id`, tres condiciones, `result` | `cars` | ENUM de condiciones y resultado | Solo lectura (tabla del gerente) |
| `trades` (261) | Operaciones de compra o venta | `appointment_id`, `employee_id`, `manager_id`, `car_id` o `spare_part_id`, `trade_type`, `status`, precios, `reserved_until`, `is_active`, `active_car_id` | Citas, personal, autos, refacciones, documentos, contratos, recibos, desglose, bitácora | Columna generada `active_car_id` + `UNIQUE` (un auto, una operación activa), `CHECK` un solo artículo, refacción solo en compra, precios > 0, reserva ≤ 72 h; `payment_method` ENUM (`Cash`, `Bank transfer`, `Financing`) | Sí: compras, ofertas de venta, vista del cliente y del personal, tarea de reservas |
| `documents` (327) | Papeles de cada operación | `trade_id`, `document_type`, `status`, `file_path` | `trades` | `UNIQUE(trade_id, document_type)`, **única FK con `ON DELETE CASCADE`** | Se crean como `Pending` (2 en compra, 5 en venta); nadie los marca como recibidos |
| `contracts` (350) | Contrato de cada operación | `contract_number` (PK, `CT-2026-0001`), `trade_id`, `pdf_path` | `trades` (1 a 1) | `UNIQUE(trade_id)` | Solo lectura |
| `receipts` (368) | Recibo de cada operación | `receipt_number` (PK), `trade_id`, `amount` | `trades` (1 a 1) | `UNIQUE(trade_id)`, `CHECK amount > 0`, índice por fecha | Solo lectura |
| `price_breakdowns` (389) | Cómo se calculó el precio final | `trade_id`, ajustes, `final_price` | `trades` (1 a 1) | `UNIQUE(trade_id)`, `CHECK final_price > 0` | Sí: se guarda en cada compra y oferta (`INSERT ... ON DUPLICATE KEY UPDATE`); solo totales, no línea por línea |
| `trade_logs` (431) | Bitácora de ofertas y cambios de precio del cliente | `client_email`, `trade_id`, `action`, precios | `trades` | ENUM `action` | Sí: ofertas de venta y cambios de precio pedido |
| `appointment_logs` (451) | Bitácora de cambios del cliente en sus citas | `client_email`, `appointment_id`, `action`, fechas anterior y nueva | `appointments` | ENUM `action ('Created','Modified','Cancelled')` | Sí: modificar y cancelar, también al cancelar una solicitud (no se registra `Created`) |
| `notifications` (471) | Avisos para el personal | `staff_id`, `message`, `is_read` | `staff` | — | Se escriben; **ninguna pantalla las muestra** |

### Fichas de conceptos de base de datos

#### Llave foránea (FOREIGN KEY)

> **En una frase:** una columna que solo puede apuntar a una fila que de verdad existe en otra tabla.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una restricción que obliga a que el valor de una columna exista como llave primaria (o única) en otra tabla. Así se mantiene la integridad referencial. |
| **¿Qué hace en CarWeb?** | Une citas con autos y personal, operaciones con citas, etc. Además, dos llaves **compuestas** `(manager_id, manager_role) → staff(staff_id, role)` garantizan que quien aprueba una operación o registra un movimiento sea un Gerente. |
| **¿Cómo funciona?** | Al insertar o actualizar, MySQL busca el valor en la tabla padre; si no existe, rechaza con error 1452. Si la columna es `NULL`, no se revisa (por eso `trades.manager_id` puede quedar vacío hasta la decisión). |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/sql/schema.sql:108`, `135-142`, `178-183`, `300-312`; el código depende de ellas, por ejemplo al borrar personal con historial (`ER_ROW_IS_REFERENCED_2` en `userController.ts:49`). |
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
| **¿Qué hace en CarWeb?** | Protege operaciones de varios pasos: crear cita, mover o cancelar cita (cambio + notificación + bitácora), crear oferta de venta (auto + cita + operación + notificación + bitácora), agendar prueba, registrar movimiento y liberar reservas. |
| **¿Cómo funciona?** | 1. `pool.getConnection()` toma una conexión propia. <br>2. `beginTransaction()`. <br>3. `SELECT ... FOR UPDATE` bloquea las filas que se van a cambiar. <br>4. Si algo falla, `rollback()`; si no, `commit()`. <br>5. `release()` en `finally`. |
| **¿Dónde y cómo se utiliza?** | `repositories/appointment.repository.ts:60-132`, `testDrive.repository.ts:67-81`, `sparePart.repository.ts:124-163`, `trade.repository.ts:476-523`, `controllers/Appointments.controller.ts:126-225` y `230-318`, `SaleOffers.controller.ts:88-153`; en el Flujo 4, `withTransaction` (`utils/transaction.ts:7-20`) en `purchaseRequest.service.ts:92`, `saleOffer.service.ts:92` y `trade.service.ts:104`. |
| **¿Qué pasa si se borra?** | La app parece funcionar, pero un error a la mitad dejaría datos a medias: por ejemplo, un auto insertado sin su operación, o una cita movida sin bitácora (fallo silencioso). Sin `FOR UPDATE`, dos personas podrían reservar el mismo horario. |
| **¿Cómo se haría en otra tecnología?** | En Python con `sqlite3`, usando la conexión como `with` (hace `commit` o `rollback` solo). |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/repositories/testDrive.repository.ts (líneas 67–81)
  async scheduleIfFree(input: ScheduleTestDriveDto): Promise<ScheduleResult> {
    const conn = await this.db.getConnection();
    try {
      await conn.beginTransaction();
      const result = await this.schedule(conn, input);
      if (result.ok) await conn.commit();
      else await conn.rollback();
      return result;
    } catch (error) {
      await conn.rollback();
      throw error;
    // ...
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
| **¿Dónde y cómo se utiliza?** | `CarWebCode/sql/schema.sql:82-86`, `107`, `134`, `215-216`, `289-299`, `377`, `402`; `sql/checks.sql` contiene pruebas que **deben fallar**. |
| **¿Qué pasa si se borra?** | Nada truena: la base aceptaría datos imposibles si el validador del backend tuviera un hueco (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | En SQLite, la misma sintaxis `CHECK (...)`. |

**En el código de CarWeb:**

```sql
-- CarWebCode/sql/schema.sql (líneas 288–299)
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
| **¿Dónde y cómo se utiliza?** | `CarWebCode/sql/schema.sql:414-422`; ninguna parte del backend intenta editar movimientos. |
| **¿Qué pasa si se borra?** | Todo sigue funcionando, pero alguien con acceso a la base podría borrar o cambiar el historial de inventario sin dejar rastro (fallo silencioso de auditoría). |
| **¿Cómo se haría en otra tecnología?** | En SQLite, con `CREATE TRIGGER ... BEGIN SELECT RAISE(ABORT, '...'); END`. |

**En el código de CarWeb:**

```sql
-- CarWebCode/sql/schema.sql (líneas 414–422)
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
| **¿Dónde y cómo se utiliza?** | `CarWebCode/sql/schema.sql:280-287`; probado en `sql/checks.sql` (bloque 2). El código también revisa `is_active` en `Cars.Controller.ts:65-71`. |
| **¿Qué pasa si se borra?** | Nada truena, pero dos clientes podrían tener operaciones activas sobre el mismo auto al mismo tiempo (fallo silencioso de concurrencia). |
| **¿Cómo se haría en otra tecnología?** | En SQLite o PostgreSQL, con un índice único parcial: `CREATE UNIQUE INDEX ... WHERE is_active = 1`. |

**En el código de CarWeb:**

```sql
-- CarWebCode/sql/schema.sql (líneas 280–287)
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
| **¿Dónde y cómo se utiliza?** | `CarWebCode/sql/schema.sql:87-88`, `110-111`, `143-146`, `184-191`, `224-226`, `313-319`, `380`. |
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
| **¿Dónde y cómo se utiliza?** | `CarWebCode/sql/schema.sql:10-14` (explicación), `341-342` (CASCADE). En el código: `deleteStaff` traduce el error 1451 a 409 (`controllers/userController.ts:44-51` y `268-270`); los autos usan baja lógica (`Out of stock`) en vez de `DELETE` (`Cars.Controller.ts:231-233`). |
| **¿Qué pasa si se borra?** | Si se quita `RESTRICT` (y queda la acción por defecto, que en InnoDB también restringe), no cambia nada. Si se cambia a `CASCADE` en `staff`, borrar a un empleado borraría sus citas y operaciones (pérdida de historial). |
| **¿Cómo se haría en otra tecnología?** | En SQLite, la misma sintaxis `ON DELETE RESTRICT` u `ON DELETE CASCADE`. |

**En el código de CarWeb:**

```sql
-- CarWebCode/sql/schema.sql (líneas 339–342)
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

Cada flujo junta varias historias de usuario. Los archivos de historias en `Documentation/UserStories/` no traen número (US-xx), así que la relación número-historia se tomó de la tabla de flujos del equipo y del nombre de cada historia.

| Flujo | Estado en el código |
| --- | --- |
| 1. Acceso del personal y catálogo | **Completo**, con bloqueo tras 3 intentos y límite por IP |
| 2. Inventario completo | **Incompleto**: el alta y edición de autos funcionan; el registro de movimientos tiene un bug y no hay totales |
| 3. Citas | **Completo**; los correos solo se escriben en el log |
| 4. Solicitud de compra-venta y precio | **Completo**: motor de precios, compra con reserva de 72 h, oferta de venta, desglose y cancelación |
| 5. Atención en la agencia | **Incompleto**: solo agendar pruebas de manejo (con sesión) |
| 6. Cierre de la operación | **Sin implementar** (solo ver la operación y vistas de lectura) |
| 7. Refacciones, recibos e ingresos | **Incompleto**: catálogo y alta de refacciones; no hay compra ni reporte de ingresos |

### 6.1 Flujo 1: acceso del personal y catálogo

**Historias:** US-02 (iniciar sesión), US-03 (ver catálogo), US-05 (ver detalle de un auto) y parte de US-20 (portal del gerente). Incluye la administración de personal y el perfil propio. **Actores:** cliente, Empleado y Gerente. **Qué logra el usuario:** el cliente navega el catálogo y abre el detalle de un auto sin cuenta. El personal inicia sesión y llega a su portal según su rol; el gerente además da de alta, edita y da de baja al personal.

**Pasos (inicio de sesión):**

1. `LoginComponent.login` envía correo y contraseña (`pages/login/login.component.ts:24-47`).
2. `AuthService.login` llama a `UserService.login` → `POST /api/v1/users/login` (`services/auth.service.ts:52-60`).
3. `createLoginLimiter` revisa que esa IP no lleve 10 fallos en 15 minutos (si no, 429) (`middlewares/rateLimit.ts:28-39`).
4. `loginUser` valida que lleguen ambos campos y busca el correo con SQL parametrizado; la misma consulta dice si la cuenta está bloqueada (`controllers/userController.ts:284-305`). Bloqueada → 423 (`userController.ts:310-313`).
5. Compara la contraseña con `bcrypt.compare`; si falla, suma un fallo (el tercero bloquea la cuenta 15 minutos) y responde 401 con el mensaje genérico "Invalid email or password." (`userController.ts:315-335`). Si acierta, reinicia el contador (`userController.ts:338-341`).
6. Firma un JWT con `sub = staff_id`, `role` y 8 horas de vigencia (`userController.ts:351-360`).
7. `AuthService.setSession` guarda usuario y token en *signals* y en `sessionStorage` (`auth.service.ts:72-80`).
8. El componente navega a `/manager` o `/employee` según el rol; los *guards* protegen esas rutas.

**Pasos (catálogo y detalle):**

1. `CarCatalogComponent` lee `?page` y `?search` como `input()` y pide `GET /api/v1/cars` con `rxResource` (`car-catalog.component.ts:28-31`).
2. `CarController.list` valida página y filtros; `CarService.listAvailable` calcula el `offset` con 20 autos por página (`car.service.ts:7-22`).
3. `buildCatalogCondition` arma el `WHERE`: solo `Available`, `In stock` y con `sale_price` (`repositories/carFilters.ts:30-53`).
4. En el detalle, `CarService.getById` devuelve el auto **en cualquier estado** con `isAvailable` (`car.service.ts:26-30`). La página vuelve a consultar cada 30 segundos para avisar si se vendió (`car-detail.component.ts:112-116`).

```mermaid
sequenceDiagram
    actor Personal
    participant Login as LoginComponent
    participant Auth as AuthService
    participant Users as UserService
    participant API as userRoutes POST /login con createLoginLimiter
    participant Ctl as loginUser
    participant DB as MySQL staff

    Personal->>Login: correo y contraseña
    Login->>Auth: login(credenciales)
    Auth->>Users: login(credenciales)
    Users->>API: POST /api/v1/users/login
    API->>Ctl: loginUser(req, res)
    Ctl->>DB: SELECT ... is_locked FROM staff WHERE email = ?
    DB-->>Ctl: fila con password_hash e is_locked
    Ctl->>Ctl: 423 si está bloqueada
    Ctl->>Ctl: bcrypt.compare
    Ctl->>DB: UPDATE failed_attempts y locked_until
    Ctl->>Ctl: jwt.sign 8h
    Ctl-->>Users: 200 token y user
    Users-->>Auth: respuesta
    Auth->>Auth: setSession en sessionStorage
    Auth-->>Login: respuesta
    Login->>Login: navigate a /manager o /employee
```

**Endpoints:**

| Método | Ruta | Quién | Qué hace | Controlador |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/users/login` | Público (límite por IP) | Inicia sesión y devuelve JWT; bloquea tras 3 fallos | `controllers/userController.ts:277` |
| GET | `/api/v1/users?search=` | Gerente | Lista personal; busca por nombre o id | `userController.ts:53` |
| POST | `/api/v1/users` | Gerente | Registra personal (hash bcrypt) | `userController.ts:82` |
| PUT | `/api/v1/users/:id` | Gerente | Edita datos, rol y contraseña opcional | `userController.ts:119` |
| DELETE | `/api/v1/users/:id` | Gerente | Borra personal (no a sí mismo; 409 si tiene historial) | `userController.ts:245` |
| GET | `/api/v1/users/me/profile` | Empleado o Gerente | Lee el perfil propio | `userController.ts:170` |
| PUT | `/api/v1/users/me/profile` | Empleado o Gerente | Edita el perfil propio (sin cambiar rol) | `userController.ts:198` |
| GET | `/api/v1/cars?page=&search=&brand=&model=` | Público | Catálogo paginado con filtros | `controllers/car.controller.ts:9` |
| GET | `/api/v1/cars/:id` | Público | Detalle del auto con `isAvailable` | `car.controller.ts:16` |

**Reglas de negocio:**

| Regla | Dónde |
| --- | --- |
| Mensaje genérico de credenciales inválidas, sin decir qué campo falló | `userController.ts:7` y `315-335` (`loginUser`) |
| El token dura 8 horas | `userController.ts:358` |
| 3 fallos seguidos bloquean la cuenta 15 minutos (423); un acierto reinicia el contador | `userController.ts:11-13` y `297-341` (`loginUser`) |
| Una contraseña nueva puesta por el gerente desbloquea la cuenta | `userController.ts:137` (`updateStaff`) |
| Máximo 10 inicios de sesión fallidos cada 15 minutos por IP (429) | `middlewares/rateLimit.ts:28-39` (`createLoginLimiter`) |
| Contraseña de al menos 8 caracteres al registrar o cambiar | `userController.ts:85-94` y `127` |
| Un gerente no puede borrar su propia cuenta | `userController.ts:252-255` (`deleteStaff`) |
| Correo repetido o personal con historial → 409 | `userController.ts:44-51` (`databaseConflict`) |
| El perfil propio no permite cambiar el rol | `userController.ts:221-227` (`updateOwnStaff`) |
| El catálogo solo muestra autos disponibles, en existencia y con precio | `carFilters.ts:30-53` (`buildCatalogCondition`) |
| 20 autos por página | `car.service.ts:7` (`CATALOG_PAGE_SIZE`) |
| La búsqueda exige que cada palabra aparezca en marca o modelo; `%` y `_` se toman literal | `carFilters.ts:19-21` y `46-50` |
| El detalle nunca expone VIN, placas ni precio de compra | `car.repository.ts:89-116` (`findById` no los selecciona) |

**Archivos involucrados:**

| Capa | Archivos |
| --- | --- |
| Frontend | `pages/login/`, `pages/home/`, `pages/car-catalog/`, `pages/car-detail/`, `pages/employee-home/`, `pages/manager-home/`, `pages/employee-profile/`, `pages/staff-management/`, `components/site-header/`, `components/search-bar/`, `components/car-card/`, `components/portal-header/`, `components/quick-access-sidebar/`, `directives/img-fallback.directive.ts`, `services/auth.service.ts`, `services/user.service.ts`, `services/car.service.ts`, `guards/` |
| Backend | `routes/userRoutes.ts`, `controllers/userController.ts`, `middlewares/rateLimit.ts`, `routes/car.routes.ts`, `controllers/car.controller.ts`, `services/car.service.ts`, `repositories/car.repository.ts`, `repositories/carFilters.ts`, `validators/car.ts`, `middlewares/auth.middleware.ts` |
| Base de datos | `staff` (con `failed_attempts` y `locked_until`), `cars`; migración `sql/migrations/005_login_lockout.sql` |

**Pruebas:** backend `tests/login.test.ts` (7: token y reinicio del contador, fallo que cuenta, 423 aunque la contraseña sea correcta, correo inexistente, 400, 429 por IP y aciertos que no cuentan), `tests/cars.test.ts` (17: paginación, filtros, detalle, 404, 400 y que no se expongan campos internos), `tests/carFilters.test.ts` (5: armado del `WHERE` y escape de `LIKE`). Frontend `login.component.spec.ts` (6), `auth.service.spec.ts` (7), `employee.guard.spec.ts` (4), `manager.guard.spec.ts` (5), `car-catalog.component.spec.ts` (5), `car-detail.component.spec.ts` (4), `car.service.spec.ts` (4), `staff-management.component.spec.ts` (2), `site-header.component.spec.ts` (6), `search-bar.component.spec.ts` (4), `employee-home` (3), `manager-home` (2), `portal-header` (3), `quick-access-sidebar` (3). **La administración de personal no tiene pruebas de backend**: solo el login (cobertura de `userController.ts`: 21 %).

**Si te preguntan…**

- **¿Qué pasa si alguien edita su rol en `sessionStorage` y pone `manager`?** El *guard* lo deja ver la pantalla, pero cada petición lleva el JWT, cuyo rol está **firmado** con `JWT_SECRET`. `authenticateToken` lee el rol del token, no del navegador, y `requireManager` responde 403.
- **¿Por qué el mismo mensaje para correo y contraseña incorrectos?** Para no revelar qué correos existen (enumeración de usuarios). La excepción es la cuenta bloqueada, que responde 423 para que el empleado sepa qué pasa; eso solo ocurre con correos que existen.
- **¿Cómo se frena la fuerza bruta?** Con dos barreras. Por **cuenta**: 3 fallos seguidos bloquean 15 minutos, aunque el atacante cambie de IP. Por **IP**: 10 fallos cada 15 minutos, aunque el atacante pruebe muchas cuentas. El bloqueo usa el reloj de MySQL (`NOW()`) y un solo `UPDATE` atómico, así que dos intentos simultáneos no se "saltan" el contador.
- **¿Por qué el detalle devuelve autos vendidos?** Para que quien abrió la página antes de la venta vea el aviso "ya no está disponible" en lugar de un 404 (`car.service.ts:24-30`).

### 6.2 Flujo 2: inventario completo

> **Incompleto.** Funciona el alta, edición, cambio de precio y baja lógica de autos (US-20) y el filtro por marca y modelo (US-04). Falta: totales por estado y valor del inventario (US-21), registrar movimientos de **autos** y el movimiento automático al aprobar una operación (US-22). El registro de movimientos de **refacciones** existe, pero **falla contra la base real** (ver "Si te preguntan").

**Historias:** US-20 (registrar y actualizar inventario), US-21 (consultar inventario), US-22 (entradas y salidas), US-04 (filtrar por marca y modelo). **Actores:** Gerente (y Empleado para movimientos de refacciones). **Qué logra el usuario:** el gerente mantiene al día los autos del lote desde una sola pantalla. Puede ver también, en solo lectura, las tablas de movimientos, citas, pruebas, inspecciones y operaciones.

**Pasos (editar un auto):**

1. `ManagerInventoryComponent` carga `GET /cars/getAllCars` con el token (`manager-inventory.component.ts:47-50`) y filtra en el navegador por texto y estado (`54-64`).
2. Al guardar, `saveCar` arma el cuerpo y pide confirmación si el precio de venta es menor al de compra (`155-194`).
3. En el backend, `authenticateToken` y `requireManager` revisan el JWT (`routes/Cars.routes.ts:9`).
4. `readInventoryCar` valida cada campo (`validators/inventoryCar.ts:57-145`).
5. `updateCar` revisa que el auto exista y esté `In stock`; si cambia el estado y tiene una operación activa, responde 409 (`controllers/Cars.Controller.ts:153-164`).
6. Ejecuta el `UPDATE` parametrizado (`Cars.Controller.ts:166-174`).

```mermaid
sequenceDiagram
    actor Gerente
    participant Inv as ManagerInventoryComponent
    participant ISvc as InventoryService
    participant MW as authenticateToken y requireManager
    participant Ctl as CarsController.updateCar
    participant Val as readInventoryCar
    participant DB as MySQL cars y trades

    Gerente->>Inv: edita y guarda
    Inv->>ISvc: update(id, car)
    ISvc->>MW: PUT /api/v1/cars/updateCar/:id con Bearer
    MW->>Ctl: next() si es gerente
    Ctl->>Val: readInventoryCar(body)
    Val-->>Ctl: datos limpios o mensaje 400
    Ctl->>DB: SELECT status FROM cars
    Ctl->>DB: SELECT trade activo si cambia el estado
    Ctl->>DB: UPDATE cars SET ...
    Ctl-->>ISvc: 200 car has been updated
    ISvc-->>Inv: respuesta
    Inv->>Inv: cars.reload()
```

**Endpoints:**

| Método | Ruta | Quién | Qué hace | Controlador |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/cars/getAllCars?includeOutOfStock=true` | Gerente | Todo el inventario en `camelCase` | `controllers/Cars.Controller.ts:81` |
| GET | `/api/v1/cars/getCarsById/:id` | Gerente | Un auto con todos sus campos | `Cars.Controller.ts:95` |
| POST | `/api/v1/cars/createCar` | Gerente | Alta de auto | `Cars.Controller.ts:116` |
| PUT | `/api/v1/cars/updateCar/:id` | Gerente | Reemplaza los datos del auto | `Cars.Controller.ts:144` |
| PATCH | `/api/v1/cars/updatePrice/:id` | Gerente | Cambia solo el precio de venta | `Cars.Controller.ts:188` |
| DELETE | `/api/v1/cars/deleteCar/:id` | Gerente | Baja lógica (`Out of stock`) | `Cars.Controller.ts:223` |
| GET | `/api/v1/cars/filterCars?brand=&model=` | Público | Filtro exacto por marca y modelo (**ninguna pantalla lo usa**; el catálogo usa `GET /cars`) | `Cars.Controller.ts:247` |
| POST | `/api/v1/spare-parts/:id/stock-movements` | Empleado o Gerente | Entrada o salida de una refacción | `controllers/sparePart.controller.ts:48` |
| GET | `/api/v1/manager/data/:table` | Gerente | Lee una de 8 tablas permitidas | `controllers/managerData.controller.ts:52` |

**Reglas de negocio:**

| Regla | Dónde |
| --- | --- |
| VIN de 17 caracteres sin I, O ni Q; se guarda en mayúsculas | `validators/carOffer.ts:77-80` (`readVin`) |
| Año entre 1990 y el año siguiente | `inventoryCar.ts:73-78` |
| Precio de venta menor al de compra solo con `confirmLowerSalePrice: true` | `inventoryCar.ts:128-130`, `Cars.Controller.ts:207-211` (`updatePrice`) |
| No se cambia el estado ni se da de baja un auto con operación activa | `Cars.Controller.ts:65-71` (`hasOperationInProgress`), `161-164`, `227-230` |
| La baja es lógica: el auto pasa a `Out of stock` y conserva su historial | `Cars.Controller.ts:231-233` (`deleteCar`) |
| VIN o placas repetidos → 409 | `Cars.Controller.ts:73-74` y `133-136` |
| Una salida solo si la refacción está `In stock`; una entrada solo si está `Out of stock` | `repositories/sparePart.repository.ts:134-137` |
| Solo se pueden leer 8 tablas, con columnas fijas (lista blanca) | `managerData.controller.ts:4-45` y `53-58` |

**Archivos involucrados:**

| Capa | Archivos |
| --- | --- |
| Frontend | `pages/manager-inventory/`, `pages/manager-table/`, `pages/spare-part-detail/`, `services/inventory.service.ts`, `services/manager-data.service.ts`, `services/spare-part.service.ts`, `models/inventory.model.ts`, `models/manager-data.model.ts` |
| Backend | `routes/Cars.routes.ts`, `controllers/Cars.Controller.ts`, `validators/inventoryCar.ts`, `validators/carOffer.ts`, `routes/managerData.routes.ts`, `controllers/managerData.controller.ts`, `routes/sparePart.routes.ts`, `controllers/sparePart.controller.ts`, `services/sparePart.service.ts`, `repositories/sparePart.repository.ts`, `validators/sparePart.ts` |
| Base de datos | `cars`, `trades`, `spare_parts`, `stock_movements` y las tablas de solo lectura |

**Pruebas:** `tests/inventory.test.ts` (15: 401 sin token, 403 a empleados, alta, confirmación de precio, VIN duplicado, bloqueo con operación activa, baja), `tests/filterCars.test.ts` (4), `tests/managerData.test.ts` (6: rol de gerente y lista blanca), `tests/spareParts.test.ts` (5, incluye el movimiento con un repositorio falso). Frontend `manager-inventory.component.spec.ts` (4), `spare-part-detail.component.spec.ts` (4).

**Si te preguntan…**

- **¿Por qué la baja es "lógica" y no un `DELETE`?** Porque el auto tiene citas, pruebas y operaciones que apuntan a él con `ON DELETE RESTRICT`. Marcarlo `Out of stock` lo saca del catálogo sin perder el historial.
- **¿El registro de movimientos funciona?** Contra MySQL real **no**: el `INSERT` usa las columnas `staff_id` y `staff_role` (`sparePart.repository.ts:140-143`), pero la tabla tiene `manager_id` y `manager_role`. MySQL responde "Unknown column" y la API devuelve 500. Lo mismo pasa al leer `GET /manager/data/stock-movements` (`managerData.controller.ts:7`). Las pruebas pasan porque usan un repositorio y una consulta falsos. Además, la tabla exige que quien registra sea Gerente, y la ruta deja entrar a Empleados.
- **¿Cómo se evita cambiar un auto que se está vendiendo?** Con `hasOperationInProgress`, que busca una operación con `is_active = TRUE`. A nivel base, la columna generada `active_car_id` impide dos operaciones activas.

### 6.3 Flujo 3: citas

> **Completo**, con dos huecos: al agendar una cita normal **no se encola ningún correo** (el enlace con el token se muestra en pantalla) y no se registra la acción `Created` en `appointment_logs`. Desde el Flujo 4, cancelar o rechazar una cita también cancela la solicitud de compra o venta que nació de ella (D9).

**Historias:** US-06 (agendar cita), US-07 (modificar cita), US-08 (cancelar cita), US-13 (aprobar citas). **Actores:** cliente, Empleado y Gerente. **Qué logra el usuario:** el cliente aparta una visita sin llamar y después la mueve o cancela con su enlace. El personal ve todas las citas, las confirma (y queda como responsable), las rechaza o cancela con motivo, o las reprograma.

**Pasos (agendar):** ver el recorrido completo en la [sección 2](#2-cómo-funciona-de-punta-a-punta).

**Pasos (el cliente mueve su cita):**

1. `ManageAppointmentComponent` lee `:id` y `?token` de la URL y pide `GET /appointments/:id/manage` con la cabecera `X-Manage-Token` (`manage-appointment.component.ts:48-54`, `services/appointment.service.ts:62-66`).
2. El backend busca la cita con `manage_token_hash = SHA2(?, 256)`; si el id o el token no coinciden, responde 404 (`controllers/Appointments.controller.ts:36-44`).
3. Al enviar la nueva fecha, `modify` revisa el horario de atención en el navegador y llama a `PATCH /appointments/:id/modify` (`manage-appointment.component.ts:100-115`).
4. `modifyAppointment` valida formato y ventana (de mañana a 30 días) (`Appointments.controller.ts:100-122`).
5. Abre transacción y bloquea la cita con `FOR UPDATE` (`Appointments.controller.ts:126-134`).
6. Rechaza si la cita no está `Pending` o `Confirmed` (409), si es una cita de compra y la nueva fecha pasa del fin de la reserva de 72 h (422, regla D3), si faltan menos de 2 horas o si el horario nuevo está ocupado (409) (`Appointments.controller.ts:143-187`).
7. Actualiza la fecha, regresa la cita a `Pending`, notifica al empleado y escribe la bitácora; luego `COMMIT` (`Appointments.controller.ts:190-209`).

```mermaid
sequenceDiagram
    actor Cliente
    participant Page as ManageAppointmentComponent
    participant FSvc as AppointmentService (Angular)
    participant Ctl as AppointmentsController.modifyAppointment
    participant DB as MySQL

    Cliente->>Page: abre el enlace con ?token
    Page->>FSvc: getManaged(id, token)
    FSvc->>Ctl: GET /appointments/:id/manage con X-Manage-Token
    Ctl->>DB: SELECT cita WHERE manage_token_hash = SHA2(token)
    Ctl-->>Page: cita, canModify y canCancel
    Cliente->>Page: elige nueva fecha
    Page->>FSvc: modify(id, token, newDatetime)
    FSvc->>Ctl: PATCH /appointments/:id/modify
    Ctl->>DB: BEGIN y SELECT ... FOR UPDATE
    Ctl->>DB: SELECT horario ocupado
    Ctl->>DB: UPDATE appointments status Pending
    Ctl->>DB: INSERT notifications y appointment_logs
    Ctl->>DB: COMMIT
    Ctl-->>Page: 200 previousDatetime y newDatetime
    Page->>Page: appointment.reload()
```

**Endpoints:**

| Método | Ruta | Quién | Qué hace | Controlador |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/appointments` | Público | Crea la cita y devuelve el token una sola vez | `controllers/appointment.controller.ts:12` |
| GET | `/api/v1/appointments` | Empleado o Gerente | Lista todas las citas (sin paginación) | `appointment.controller.ts:24` |
| PATCH | `/api/v1/appointments/:id/status` | Empleado o Gerente | Confirma, rechaza o cancela | `appointment.controller.ts:33` |
| PATCH | `/api/v1/appointments/:id/reschedule` | Empleado o Gerente | Cambia fecha y hora | `appointment.controller.ts:75` |
| GET | `/api/v1/appointments/:id/manage` | Cliente con token (cabecera `X-Manage-Token`) | Ve su cita y su oferta de venta | `controllers/Appointments.controller.ts:22` |
| PATCH | `/api/v1/appointments/:id/modify` | Cliente con token (en el cuerpo) | Mueve su cita | `Appointments.controller.ts:85` |
| PATCH | `/api/v1/appointments/:id/cancel` | Cliente con token (en el cuerpo) | Cancela su cita | `Appointments.controller.ts:230` |

**Reglas de negocio:**

| Regla | Dónde |
| --- | --- |
| Horario: lunes a viernes 9–17 h, sábado 9–15 h, domingo cerrado | `validators/appointment.ts:86-108` (`parseDatetime`) |
| Solo fechas futuras y hasta 30 días | `validators/appointment.ts:69-84` |
| Un cliente no puede tener dos citas activas a la misma hora | `repositories/appointment.repository.ts:82-97` y `UNIQUE(client_email, appointment_datetime)` en `schema.sql:176` |
| El auto debe existir y estar `Available` (se bloquea con `FOR UPDATE`) | `appointment.repository.ts:67-81` y `99-101` |
| Una "Sale evaluation" puede no tener auto | `validators/appointment.ts:164-169` |
| Solo se guarda el hash SHA-256 del token | `services/appointment.service.ts:19`, `utils/manageToken.ts:4-15` |
| Transiciones válidas: `Pending` → `Confirmed`, `Rejected` o `Cancelled`; `Confirmed` → `Cancelled` | `appointment.repository.ts:194-200` (`updateStatus`) |
| Rechazar o cancelar exige un motivo | `services/appointment.service.ts:73-80` |
| Quien confirma queda como empleado responsable (si no había uno) | `appointment.repository.ts:192-193` |
| La reprogramación del personal no puede chocar con otra cita del mismo cliente | `appointment.repository.ts:231-240` (`reschedule`) |
| El cliente solo mueve o cancela citas `Pending` o `Confirmed` | `Appointments.controller.ts:7` (`MODIFIABLE`) |
| El cliente no puede mover su cita a menos de 2 horas del inicio | `Appointments.controller.ts:8` y `163-169` |
| La cita movida regresa a `Pending` y se avisa al empleado | `Appointments.controller.ts:190-201` |
| Cancelar exige `confirm: true`; el motivo es opcional (máximo 255) | `Appointments.controller.ts:245-254` |
| Una cita de compra no se puede mover después del fin de la reserva de 72 h (D3) | `Appointments.controller.ts:149-161` |
| Cancelar (cliente) o rechazar y cancelar (personal) una cita también cancela su operación y libera el auto apartado (D9) | `Appointments.controller.ts:287-288`, `repositories/appointment.repository.ts:218-221`, `trade.repository.ts:137-159` |

**Archivos involucrados:**

| Capa | Archivos |
| --- | --- |
| Frontend | `pages/car-detail/`, `components/appointment-modal/`, `pages/manage-appointment/`, `pages/employee-appointments/`, `services/appointment.service.ts`, `models/appointment.model.ts`, `utils/datetime.ts`, `utils/http-error.ts` |
| Backend | `routes/appointment.routes.ts`, `controllers/appointment.controller.ts`, `services/appointment.service.ts`, `repositories/appointment.repository.ts`, `validators/appointment.ts`, `dtos/appointments/AppointmentDto.ts`, `routes/Appointments.routes.ts`, `controllers/Appointments.controller.ts` |
| Base de datos | `appointments`, `cars`, `staff`, `notifications`, `appointment_logs` y, por D9, `trades` |

**Pruebas:** `tests/Appointments.test.ts` (18: cancelar, modificar y ver con token; 400, 404, 409 y 500 con *rollback*), `tests/appointmentService.test.ts` (3: el token se devuelve una vez y se guarda solo su hash). Frontend `employee-appointments.component.spec.ts` (4), `manage-appointment.component.spec.ts` (8), `car-detail.component.spec.ts` (4). **Las rutas del personal (`status`, `reschedule`, `listAll`) casi no tienen pruebas de backend**: solo T4.21 y la de confirmar, en `tests/flow4.integration.test.ts`, usan `PATCH /status` contra MySQL real.

**Si te preguntan…**

- **¿Cómo sabe el sistema que la cita es del cliente si no tiene cuenta?** Al crearla se genera un token aleatorio de 64 caracteres hexadecimales. El cliente recibe el token y la base guarda solo su SHA-256. Cada consulta compara `manage_token_hash = SHA2(token, 256)`; si alguien roba la base, no puede usar los hashes como enlaces.
- **¿Por qué id o token incorrecto dan el mismo 404?** Para que nadie pueda probar ids y saber cuáles existen (`Appointments.controller.ts:136-141`).
- **¿Qué evita que dos personas aparten el mismo horario?** La transacción con `SELECT ... FOR UPDATE` serializa las peticiones, y el `UNIQUE(client_email, appointment_datetime)` es la última defensa. Ojo: el backend **no revisa el horario de atención** cuando el cliente mueve su cita; solo lo revisa el navegador (`manage-appointment.component.ts:104`). Por la API se podría mover una cita a las 23:00.

### 6.4 Flujo 4: solicitud de compra-venta y precio

> **Completo**, con dos límites: los correos **no se envían de verdad** (`LogMailer` solo los escribe en el log) y `recalculateForTrade`, que recalcula el precio tras la inspección, todavía no tiene *endpoint* (es para el Flujo 5).

**Historias:** US-09 (solicitar comprar un auto), US-10 (ofrecer mi auto en venta) y US-11 (ver el desglose del precio). **Actores:** cliente, Empleado (recibe la solicitud) y Gerente (recibe alertas de precio). **Qué logra el usuario:** el cliente ve el precio final de un auto con su desglose, elige forma de pago y lo aparta 72 horas con una cita. También puede ofrecer su propio auto y recibir una estimación. Desde el enlace de su cita ve su solicitud, su desglose y sus documentos, y puede cancelarla.

#### El motor de precios (US-11)

Todo precio sale de una sola función **pura**, `calculatePrice` (`backend/src/services/pricing.engine.ts:66`): no lee la base ni el reloj, recibe todo como parámetro y calcula en **centavos** para no perder decimales. Las reglas viven en `backend/src/config/pricing.ts:8-38` y son valores de ejemplo que el equipo ajusta con el cliente.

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

Si el auto no tiene precio base o el resultado no es positivo, lanza `PriceNotAvailableError` (422) y `ManagerAlertService` avisa a todos los gerentes, como máximo una vez cada 24 horas por auto (`services/managerAlert.service.ts:27-54`).

#### Pasos (solicitud de compra, US-09)

1. En el detalle del auto, el botón **Request to buy** lleva a `/cars/:id/buy` (`pages/car-detail/car-detail.component.html:48-52`).
2. `BuyCarComponent` pide el desglose con `GET /cars/:id/quote?paymentMethod=` cada vez que cambia la forma de pago, y los horarios libres con `GET /purchase-requests/slots` (`pages/buy-car/buy-car.component.ts:63-77`).
3. Al enviar, `POST /purchase-requests` lleva auto, forma de pago, contacto y horario, **sin precio** (`buy-car.component.ts:94-114`). Un campo de más, como `price`, responde 400 (`validators/purchaseRequest.ts:22-27`).
4. `PurchaseRequestService.requestPurchase` revisa que el correo no tenga ya 3 operaciones activas (`services/purchaseRequest.service.ts:83-87`).
5. Dentro de **una transacción** (`withTransaction`):
   1. Calcula el precio en el servidor.
   2. Revisa que la cita caiga dentro de las próximas 72 horas, con el reloj de MySQL.
   3. **Aparta el auto** con un solo `UPDATE ... WHERE status = 'Available'`; si cambió 0 filas, otro cliente lo apartó (409).
   4. Revisa el horario y asigna al empleado con menos operaciones activas (503 si no hay ninguno).
   5. Crea la cita `Purchase`, la operación con `reserved_until = NOW() + 72 h`, el desglose, los 2 documentos requeridos y la notificación (`purchaseRequest.service.ts:92-159`).
6. Solo **después** del `COMMIT` encola los correos al cliente y al empleado y escribe el evento en el log (`purchaseRequest.service.ts:167-196`).
7. La pantalla muestra la confirmación y el enlace para administrar la solicitud.

```mermaid
sequenceDiagram
    actor Cliente
    participant Buy as BuyCarComponent
    participant PR as PurchaseRequestService (Angular)
    participant Ctl as PurchaseRequestController
    participant Svc as PurchaseRequestService (backend)
    participant Price as PricingService y calculatePrice
    participant Repo as MySqlTradeRepository
    participant DB as MySQL
    participant Mail as enqueueMail

    Cliente->>Buy: forma de pago, horario y contacto
    Buy->>PR: create(solicitud sin precio)
    PR->>Ctl: POST /api/v1/purchase-requests
    Ctl->>Svc: requestPurchase(parsePurchaseRequest(body))
    Svc->>Repo: countActiveTradesByEmail
    Svc->>DB: BEGIN
    Svc->>Price: quoteCar(carId, paymentMethod)
    Svc->>Repo: isWithin72Hours
    Svc->>Repo: reserveCar UPDATE WHERE status Available
    Repo-->>Svc: true o false (409)
    Svc->>Repo: isSlotTaken y pickEmployee
    Svc->>Repo: insertAppointment, insertTrade, insertDocuments
    Svc->>Price: saveBreakdown
    Svc->>DB: COMMIT
    Svc->>Mail: correos al cliente y al empleado
    Svc-->>Buy: 201 con desglose, documentos y manageToken
```

#### Pasos (oferta de venta, US-10)

1. **Paso 1:** `SellMyCarComponent.bookEvaluation` agenda una cita `Sale evaluation` sin auto (`pages/sell-my-car/sell-my-car.component.ts:130`).
2. **Paso 2:** `getEstimate` llama a `POST /sale-offers/estimate` (`sell-my-car.component.ts:165`). `PricingService.estimateOffer` toma como precio base el **promedio** de `base_price` de los autos con la misma marca, modelo y año (`repositories/pricing.repository.ts:61-69`) y aplica el motor con el margen de 15 %. Si no hay autos parecidos o el resultado es menor a $20 000, responde 422.
3. **Paso 3:** el cliente elige de 3 a 10 fotos y acepta; `submitOffer` envía todo (`sell-my-car.component.ts:197`).
4. `SaleOfferService.offer` revisa la aceptación y las fotos (bytes reales; más de 5 MB → 413) y **vuelve a calcular** la estimación (`services/saleOffer.service.ts:80-88`).
5. En una transacción: valida la cita con el hash del token, el límite de 3 operaciones, elige empleado, guarda las fotos con nombres aleatorios, crea el auto (`Pending evaluation`, fuera del catálogo), la operación `Sale`, el desglose, los 5 documentos, la notificación y la bitácora (`saleOffer.service.ts:92-137`).
6. Si algo falla, borra las fotos guardadas (`saleOffer.service.ts:173-179`). Después del `COMMIT`, correos y log.
7. **Precio pedido:** desde la página de la cita, `PATCH /sale-offers/:id/listing-price` permite pedir hasta 10 % más, una vez cada 24 horas (`controllers/SaleOffers.controller.ts:67-154`).

#### Pasos (ver y cancelar la solicitud)

1. `ManageAppointmentComponent` carga la cita y, si es de compra o tiene oferta, pide `GET /appointments/:id/request` con la cabecera `X-Manage-Token` (`pages/manage-appointment/manage-appointment.component.ts:57-70`).
2. **Cancel request** pide una confirmación en pantalla y luego llama a `PATCH /appointments/:id/request/cancel` (`manage-appointment.component.ts:126-135`).
3. `TradeService.cancelByCustomer` usa `cancelLinkedTrade`: en la misma transacción cancela la operación, regresa el auto a `Available` si estaba apartado y cancela la cita (`services/trade.service.ts:97-138`).

**Endpoints:**

| Método | Ruta | Quién | Qué hace | Controlador |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/cars/:id/quote?paymentMethod=` | Público | Desglose del precio de un auto disponible; no guarda nada | `controllers/purchaseRequest.controller.ts:11` |
| GET | `/api/v1/purchase-requests/slots?carId=` | Público | Horarios libres dentro de las próximas 72 h | `purchaseRequest.controller.ts:18` |
| POST | `/api/v1/purchase-requests` | Público (límite por IP) | Aparta el auto 72 h y crea cita, operación, desglose y documentos | `purchaseRequest.controller.ts:24` |
| POST | `/api/v1/sale-offers/estimate` | Público | Estimación con desglose; no guarda nada | `controllers/SaleOffers.controller.ts:34` |
| POST | `/api/v1/sale-offers` | Cliente con token (límite por IP) | Crea auto y operación de venta | `SaleOffers.controller.ts:43` |
| PATCH | `/api/v1/sale-offers/:id/listing-price` | Cliente con token | Cambia el precio pedido | `SaleOffers.controller.ts:67` |
| GET | `/api/v1/appointments/:id/request` | Cliente con token (cabecera) | Ve su solicitud, desglose y documentos | `controllers/trade.controller.ts:21` |
| PATCH | `/api/v1/appointments/:id/request/cancel` | Cliente con token (cuerpo) | Cancela la solicitud y su cita | `trade.controller.ts:28` |
| GET | `/api/v1/trades/:id` | Empleado o Gerente | Operación completa con datos del cliente y desglose | `trade.controller.ts:15` |

**Reglas de negocio:**

| Regla | Dónde |
| --- | --- |
| El precio siempre lo calcula el servidor; un campo `price` en la petición responde 400 | `validators/purchaseRequest.ts:22-27`, `controllers/SaleOffers.controller.ts:16-25` |
| Cálculo en centavos y redondeo al final | `services/pricing.engine.ts:53-58` |
| Sin precio base → 422 y alerta a los gerentes (máximo 1 cada 24 h) | `pricing.engine.ts:67-69`, `services/pricing.service.ts:61-66`, `services/managerAlert.service.ts:27-33` |
| Un auto se aparta con un `UPDATE` condicional: solo gana una petición | `repositories/trade.repository.ts:281-287` (`reserveCar`) |
| La reserva dura 72 horas y la cita debe caer dentro de ese plazo | `trade.repository.ts:295-301` y `353-355`, `purchaseRequest.service.ts:96-100` |
| Máximo 3 operaciones activas por correo | `purchaseRequest.service.ts:19` y `83-87`, `saleOffer.service.ts:101-105` |
| Se asigna el Empleado con menos operaciones activas (503 si no hay) | `trade.repository.ts:322-334` (`pickEmployee`) |
| Documentos requeridos: 2 en compra, 5 en venta | `trade.repository.ts:9-12` (`REQUIRED_DOCUMENTS`) |
| Venta: de 3 a 10 fotos JPG o PNG reales, de hasta 5 MB (más grande → 413) | `saleOffer.service.ts:22-23` y `182-190`, `utils/photo.util.ts:18-33` |
| Venta: mínimo $20 000 para comprar en línea | `saleOffer.service.ts:25` y `75` |
| Precio pedido: hasta 10 % sobre la estimación, una vez cada 24 h | `SaleOffers.controller.ts:10-11` y `92-121` |
| Cancelar o rechazar la cita cancela también la operación ligada y libera el auto (D9) | `trade.repository.ts:137-159` (`cancelLinkedTrade`), usado en `Appointments.controller.ts:288` y `appointment.repository.ts:218-221` |
| Una cita de compra no se puede mover después de que termine la reserva (D3) | `controllers/Appointments.controller.ts:149-161` |
| Los correos se encolan **después** del `COMMIT` y se reintentan 3 veces | `services/mailer.ts:37-68` |
| El log solo guarda ids y montos, nunca nombres, correos ni tokens | `utils/logger.ts:23-30` |
| A las 72 h, la tarea programada cancela la operación, libera el auto y cancela la cita (no toca citas ya atendidas) | `trade.repository.ts:462-525`, `jobs/reservationExpiry.job.ts:13-37` |

**Archivos involucrados:**

| Capa | Archivos |
| --- | --- |
| Frontend | `pages/buy-car/`, `pages/sell-my-car/`, `pages/manage-appointment/`, `components/price-breakdown/`, `services/pricing.service.ts`, `services/purchase-request.service.ts`, `services/trade-request.service.ts`, `services/sale-offer.service.ts`, `models/price-breakdown.model.ts`, `models/purchase-request.model.ts`, `models/trade-request.model.ts` |
| Backend | `config/pricing.ts`, `services/pricing.engine.ts`, `services/pricing.service.ts`, `services/managerAlert.service.ts`, `services/purchaseRequest.service.ts`, `services/saleOffer.service.ts`, `services/trade.service.ts`, `services/mailer.ts`, `repositories/pricing.repository.ts`, `repositories/trade.repository.ts`, `controllers/purchaseRequest.controller.ts`, `controllers/SaleOffers.controller.ts`, `controllers/trade.controller.ts`, `routes/purchaseRequest.routes.ts`, `routes/SaleOffers.routes.ts`, `routes/trade.routes.ts`, `validators/purchaseRequest.ts`, `validators/carOffer.ts`, `middlewares/rateLimit.ts`, `utils/` (`manageToken`, `schedule`, `transaction`, `logger`, `photo.util`), `jobs/reservationExpiry.job.ts` |
| Base de datos | `trades` (con `payment_method`), `cars`, `appointments`, `price_breakdowns`, `documents`, `notifications`, `trade_logs`, `appointment_logs`; migración `sql/migrations/004_flow4_payment_method.sql` |

**Pruebas:**
- `tests/pricing.engine.test.ts` (11): cada regla del motor, centavos y redondeo.
- `tests/pricing.service.test.ts` (13): cotización, estimación y alertas a gerentes.
- `tests/flow4.integration.test.ts` (35): **contra MySQL real** en la base `carweb_test`. Cubre T4.1–T4.22: dos clientes que piden el mismo auto a la vez, *rollback*, fotos falsas, 413, tarea de 72 h, D3 y D9.
- `tests/saleOffers.test.ts` (8) y `tests/carOffer.test.ts` (9).
- `tests/reservationExpiry.job.test.ts` (5).
- Frontend: `buy-car.component.spec.ts` (5), `price-breakdown.component.spec.ts` (2), `sell-my-car.component.spec.ts` (7), `manage-appointment.component.spec.ts` (8).

**Si te preguntan…**

- **¿Cómo se evita que dos personas aparten el mismo auto?** Con tres barreras:
  1. `reserveCar` ejecuta `UPDATE cars SET status = 'Reserved' WHERE car_id = ? AND status = 'Available'`. MySQL bloquea la fila, así que solo la primera petición cambia 1 fila; la segunda cambia 0 y recibe 409.
  2. La columna generada `active_car_id` con `UNIQUE` impide dos operaciones activas del mismo auto.
  3. La prueba T4.2 lo comprueba con dos peticiones simultáneas contra MySQL real.
- **¿Qué pasa a las 72 horas?** La tarea `startReservationExpiryJob` corre al arrancar y cada 5 minutos. Cada operación vencida se libera en su propia transacción: la operación queda `Cancelled`, el auto vuelve a `Available` y la cita se cancela con el motivo "Reservation expired (72 h)". No toca operaciones cuya cita ya está `Completed`. Correrla dos veces no cambia nada la segunda vez.
- **¿Por qué el motor de precios es una función pura?** Porque así se prueba sin base de datos ni reloj, y el mismo cálculo sirve para cotizar, para estimar y, en el Flujo 5, para recalcular tras la inspección.
- **¿Por qué los correos se mandan después del `COMMIT`?** Si el servidor de correo falla o tarda, la solicitud del cliente no se deshace ni se retrasa. Además, un correo no se puede "deshacer" con un `ROLLBACK`.

### 6.5 Flujo 5: atención en la agencia

> **Incompleto.** Solo se pueden **agendar** pruebas de manejo (US-14). No hay código para registrar la hora real de inicio y fin ni las observaciones, para inspeccionar autos (US-15) ni para verificar documentos (US-16); las tablas `inspections` y `documents` solo se pueden leer en la vista del gerente. Las rutas de pruebas de manejo exigen sesión de Empleado o Gerente.

**Historias:** US-14 (pruebas de manejo), US-15 (inspeccionar autos), US-16 (verificar documentos). **Actores:** Empleado (y Gerente, que la pantalla también deja entrar). **Qué logra el usuario:** el empleado ve las citas de tipo "Test drive" que aún no tienen prueba, elige una y la agenda; el sistema impide que el mismo auto tenga dos pruebas que se traslapen.

**Pasos:**

1. `EmployeeTestDrivesComponent` carga las citas pendientes y las pruebas próximas (`employee-test-drives.component.ts:31-32`).
2. Al elegir una cita, propone su hora y 45 minutos de duración (`48-58`).
3. `submit` envía `appointmentId`, `carId` y el horario a `POST /test-drives` con el token (`60-86`, `services/test-drive.service.ts:34-36`). El backend toma al empleado que acompaña del token, no del cuerpo (`controllers/testDrive.controller.ts:11-14`).
4. `parseScheduleTestDrive` normaliza fechas y exige fin mayor que inicio (`validators/testDrive.ts:33-47`).
5. `scheduleIfFree` abre transacción, bloquea la fila del auto con `FOR UPDATE`, revisa auto, empleado, cita, tipo de cita y prueba previa, busca traslapes e inserta (`repositories/testDrive.repository.ts:67-187`).
6. `TestDriveService.schedule` convierte las fallas en 404 o 409 (`services/testDrive.service.ts:22-30`).

```mermaid
sequenceDiagram
    actor Empleado
    participant Page as EmployeeTestDrivesComponent
    participant TSvc as TestDriveService (Angular)
    participant Ctl as TestDriveController
    participant Svc as TestDriveService (backend)
    participant Repo as MySqlTestDriveRepository
    participant DB as MySQL

    Empleado->>Page: elige cita y horario
    Page->>TSvc: schedule(datos)
    TSvc->>Ctl: POST /api/v1/test-drives con Bearer
    Ctl->>Svc: schedule(parseScheduleTestDrive(body))
    Svc->>Repo: scheduleIfFree(input)
    Repo->>DB: BEGIN y SELECT car FOR UPDATE
    Repo->>DB: revisa staff, cita y prueba previa
    Repo->>DB: SELECT traslape del mismo auto
    Repo->>DB: INSERT test_drives y COMMIT
    Repo-->>Svc: ok o motivo de falla
    Svc-->>Ctl: TestDriveDto o ConflictError 409
    Ctl-->>Page: 201 o error
    Page->>Page: recarga pendientes y próximas
```

**Endpoints:**

| Método | Ruta | Quién | Qué hace | Controlador |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/test-drives` | Empleado o Gerente | Pruebas que aún no terminan | `controllers/testDrive.controller.ts:17` |
| GET | `/api/v1/test-drives/pending-appointments` | Empleado o Gerente | Citas "Test drive" desde hoy sin prueba | `testDrive.controller.ts:22` |
| POST | `/api/v1/test-drives` | Empleado o Gerente | Agenda una prueba sin traslapes; el acompañante es el usuario del token | `testDrive.controller.ts:11` |

**Reglas de negocio:**

| Regla | Dónde |
| --- | --- |
| Dos horarios se traslapan si cada uno empieza antes de que termine el otro; tocarse está permitido | `testDrive.repository.ts:157-171` |
| Las solicitudes para el mismo auto se procesan una a la vez (bloqueo de la fila del auto) | `testDrive.repository.ts:131-136` |
| La cita debe ser de tipo `Test drive` y no tener ya una prueba | `testDrive.repository.ts:144-155` y `UNIQUE(appointment_id)` en `schema.sql:214` |
| Cualquier miembro del personal puede acompañar | `testDrive.repository.ts:138-142` |
| El fin debe ser posterior al inicio | `validators/testDrive.ts:43-45` y `CHECK` en `schema.sql:215` |
| Las fechas se manejan como texto local `YYYY-MM-DD HH:mm:ss`, sin zona horaria | `validators/testDrive.ts:4-6` |

**Archivos involucrados:**

| Capa | Archivos |
| --- | --- |
| Frontend | `pages/employee-test-drives/`, `services/test-drive.service.ts`, `models/test-drive.model.ts` |
| Backend | `routes/testDrive.routes.ts`, `controllers/testDrive.controller.ts`, `services/testDrive.service.ts`, `repositories/testDrive.repository.ts`, `validators/testDrive.ts`, `dtos/testDrives/TestDriveDto.ts` |
| Base de datos | `test_drives`, `appointments`, `cars`, `staff` |

**Pruebas:** `tests/testDrives.test.ts` (25: horario sin traslape, horarios que se tocan, mismo horario en otro auto, 409, 404, validaciones, listados, 401 sin token, 403 sin rol y que se ignore el `employeeId` del cuerpo), frontend `employee-test-drives.component.spec.ts` (9).

**Si te preguntan…**

- **¿Cómo se evita que dos empleados agenden el mismo auto a la misma hora?** El `SELECT ... FOR UPDATE` sobre la fila del auto hace que la segunda transacción espere a que termine la primera. Cuando por fin revisa traslapes, ya ve la prueba recién insertada y responde 409.
- **¿Por qué no se usa `Date` de JavaScript para las fechas?** Porque MySQL `DATETIME` guarda la hora local de la agencia sin zona horaria; convertirla a `Date` podría moverla horas. Se compara como texto con formato fijo.
- **Huecos que conviene reconocer:** no se revisa `test_drive_authorized` del auto ni se cambia su estado a `In test drive`.

### 6.6 Flujo 6: cierre de la operación

> **Sin implementar.** No hay endpoints, servicios ni pantallas para registrar compras (US-17), registrar ventas (US-18) ni aprobar o rechazar operaciones y generar el contrato (US-19). En el portal, las tarjetas "Register a purchase", "Register a sale", "Documents" y "Contracts" no tienen ruta (`pages/employee-home/employee-home.component.ts:28-32`, `pages/manager-home/manager-home.component.ts:28-32`). No hay librería de PDF.

**Lo que sí existe:**

| Pieza | Dónde | Para qué sirve hoy |
| --- | --- | --- |
| Tablas `trades`, `documents`, `contracts`, `receipts`, `price_breakdowns` | `CarWebCode/sql/schema.sql:261-406` | Modelo de datos listo, con reglas (CHECK, UNIQUE, FK compuesta al Gerente aprobador) |
| Datos de ejemplo de una compra y una venta | `CarWebCode/sql/seed.sql:114-148` | Para mostrar las tablas en la vista del gerente |
| Consultas de ejemplo | `CarWebCode/sql/queries.sql` | Unir operación, cita, auto y empleado |
| Vista de solo lectura | `GET /api/v1/manager/data/trades`, `/documents`, `/contracts`, `/receipts` → `pages/manager-table/` | El gerente puede **ver** los registros |
| Tarea de reservas | `jobs/reservationExpiry.job.ts` | Cancela operaciones vencidas (ver 6.4) |
| Vista de una operación para el personal | `GET /api/v1/trades/:id` → `services/trade.service.ts:64` | Datos del cliente, auto, documentos y desglose; base para el futuro registro de compra o venta |
| Documentos requeridos | `repositories/trade.repository.ts:9-12` | Se crean `Pending` al nacer cada solicitud (2 o 5); falta la pantalla para marcarlos como recibidos |
| `recalculateForTrade` | `services/pricing.service.ts:100` | Recalcula el precio tras la inspección; ningún *endpoint* la usa todavía |

**Pruebas:** ninguna específica del cierre; `tests/managerData.test.ts` cubre la vista de solo lectura y T4.22 (`flow4.integration.test.ts`) cubre `GET /trades/:id`.

**Si te preguntan…** di con claridad que el cierre está modelado en la base pero no programado. La regla más fuerte ya está en el esquema: `fk_trades_manager` obliga a que el aprobador sea un `staff` con rol `Manager` (`schema.sql:305-308`).

### 6.7 Flujo 7: refacciones, recibos e ingresos

> **Incompleto.** Existe el catálogo público de refacciones, su detalle, el alta (solo Gerente) y el registro de entradas y salidas (ver el bug en 6.2). **Falta** que el cliente compre refacciones (US-12) y el reporte de recibos e ingresos (US-23); los recibos solo se pueden leer como tabla en `/manager/data/receipts`, sin totales ni filtros por fecha.

**Historias:** US-12 (comprar refacciones), US-23 (consultar recibos e ingresos). **Actores:** cliente, Empleado y Gerente. **Qué logra el usuario:** el cliente busca refacciones por marca o modelo compatible; el gerente registra nuevas refacciones, opcionalmente ligadas al auto del que salieron.

**Pasos (alta de refacción):**

1. `SparePartsComponent` valida marca, modelo y precio (`pages/spare-parts/spare-parts.component.ts:31-50`).
2. `SparePartService.createSparePart` envía `POST /spare-parts` con el token (`services/spare-part.service.ts:54-69`).
3. `authenticateToken` y `requireManager` revisan el JWT (`routes/sparePart.routes.ts:24-29`).
4. `parseCreateSparePart` valida (`validators/sparePart.ts:9-70`); el repositorio revisa que el `carId` exista e inserta (`repositories/sparePart.repository.ts:82-116`).

```mermaid
sequenceDiagram
    actor Gerente
    participant Page as SparePartsComponent
    participant SPS as SparePartService (Angular)
    participant MW as authenticateToken y requireManager
    participant Ctl as SparePartController.create
    participant Svc as SparePartService (backend)
    participant Repo as MySqlSparePartRepository
    participant DB as MySQL

    Gerente->>Page: marca, modelo, precio y auto opcional
    Page->>SPS: createSparePart(datos)
    SPS->>MW: POST /api/v1/spare-parts con Bearer
    MW->>Ctl: next()
    Ctl->>Svc: create(parseCreateSparePart(body))
    Svc->>Repo: create(dto)
    Repo->>DB: SELECT car_id si viene carId
    Repo->>DB: INSERT INTO spare_parts
    Repo-->>Svc: SparePartDto
    Svc-->>Ctl: SparePartDto o NotFoundError
    Ctl-->>Page: 201 Spare part registered successfully
```

**Endpoints:**

| Método | Ruta | Quién | Qué hace | Controlador |
| --- | --- | --- | --- | --- |
| GET | `/api/v1/spare-parts?page=&search=` | Público | Catálogo paginado (20) con búsqueda | `controllers/sparePart.controller.ts:30` |
| GET | `/api/v1/spare-parts/:id` | Público | Detalle de una refacción | `sparePart.controller.ts:43` |
| POST | `/api/v1/spare-parts` | Gerente | Alta de refacción | `sparePart.controller.ts:19` |
| POST | `/api/v1/spare-parts/:id/stock-movements` | Empleado o Gerente | Entrada o salida (documentado en 6.2) | `sparePart.controller.ts:48` |
| GET | `/api/v1/manager/data/receipts` | Gerente | Recibos en solo lectura (documentado en 6.2) | `managerData.controller.ts:52` |

**Reglas de negocio:**

| Regla | Dónde |
| --- | --- |
| Precio mayor que 0 (también `CHECK` en la base) | `validators/sparePart.ts:53-55`, `schema.sql:107` |
| Marca y modelo obligatorios, máximo 50 caracteres | `validators/sparePart.ts:41-51` |
| Si se indica `carId`, el auto debe existir | `repositories/sparePart.repository.ts:84-93` |
| Búsqueda de hasta 100 caracteres, con `%` y `_` tomados literal | `sparePart.controller.ts:32-39`, `sparePart.repository.ts:49-52` |
| 20 refacciones por página | `services/sparePart.service.ts:17` |

**Archivos involucrados:**

| Capa | Archivos |
| --- | --- |
| Frontend | `pages/spare-part-catalog/`, `pages/spare-part-detail/`, `pages/spare-parts/`, `services/spare-part.service.ts`, `models/spare-part.model.ts`, `pages/manager-table/` |
| Backend | `routes/sparePart.routes.ts`, `controllers/sparePart.controller.ts`, `services/sparePart.service.ts`, `repositories/sparePart.repository.ts`, `validators/sparePart.ts`, `dtos/spareParts/SparePartDto.ts` |
| Base de datos | `spare_parts`, `cars`, `stock_movements`, `receipts` |

**Pruebas:** `tests/spareParts.test.ts` (5: búsqueda con paginación, detalle y 404, movimiento por un empleado, rechazo sin rol, valores inválidos). Frontend `spare-part-catalog.component.spec.ts` (4, incluye la flecha de regreso al portal según el rol), `spare-part-detail.component.spec.ts` (4). La página de alta (`spare-parts.component.ts`) no tiene pruebas.

**Si te preguntan…**

- **¿El catálogo muestra solo refacciones disponibles?** No: aunque el método se llama `findAvailable`, no filtra por `status` ni `inventory_status` (`sparePart.repository.ts:49-58`). Muestra también las vendidas y las que están fuera de almacén, con su estado.
- **¿Por qué una refacción puede tener `car_id`?** Porque la agencia desarma autos que ya no se pueden vender (estado `Spare parts`) y registra de cuál salió cada pieza.

---

## 7. Librerías

Esta sección lista **todas** las dependencias directas de los dos `package.json` y después da una ficha a cada librería que el código importa. Las que ya tienen ficha en la [sección 3](#3-tecnologías) solo llevan un enlace.

### Tabla de dependencias directas

**Backend (`CarWebCode/backend/package.json`)**

| Librería | Versión | Tipo | Para qué se usa en CarWeb | Archivo donde se usa |
| --- | --- | --- | --- | --- |
| `express` | `^5.3.0` | Producción | Servidor HTTP y rutas | `src/server.ts`, `src/routes/*.ts` |
| `cors` | `^2.8.6` | Producción | Solo el origen del frontend puede leer las respuestas | `src/server.ts:24` |
| `helmet` | `^8.3.0` | Producción | Cabeceras HTTP de seguridad | `src/server.ts:23` |
| `express-rate-limit` | `^8.7.5` | Producción | Límite de peticiones por IP (login, compras y ofertas) | `src/middlewares/rateLimit.ts` |
| `dotenv` | `^18.0.9` | Producción | Carga el archivo `.env` | `src/app.ts:9`, `src/conf/*.ts` |
| `mysql2` | `^3.24.6` | Producción | *Pool* y consultas a MySQL | `src/conf/dbConnection.ts`, `src/repositories/`, varios controladores |
| `sequelize` | `^6.37.8` | Producción | Solo `authenticate()` y `sync()` al arrancar; no hay modelos | `src/conf/sequelize.connection.ts` |
| `bcryptjs` | `^3.0.3` | Producción | Hash y comparación de contraseñas | `src/controllers/userController.ts` |
| `jsonwebtoken` | `^9.0.3` | Producción | Firmar y verificar JWT | `userController.ts`, `middlewares/auth.middleware.ts` |
| `express-validator` | `^7.3.2` | Producción | **Instalada; su único archivo (`validators/cars.validators.ts`) no lo importa nadie** | — |
| `@types/cors`, `@types/express`, `@types/jsonwebtoken`, `@types/node`, `@types/supertest` | `^2.8.19`, `^5.0.6`, `^9.0.10`, `^26.6.5`, `^7.2.1` | Desarrollo | Tipos de TypeScript; no generan código | Compilador |
| `nodemon` | `^3.1.11` | Desarrollo | **Instalada pero sin uso** (`npm run dev` usa `tsx --watch`) | — |
| `supertest` | `^7.3.1` | Desarrollo | Peticiones HTTP falsas en pruebas | 10 archivos de `tests/` |
| `tsx` | `^4.23.15` | Desarrollo | Ejecuta TypeScript sin compilar (`npm run dev`) | `package.json` |
| `typescript` | `^7.0.2` | Desarrollo | Compilador (`npm run build`) | `tsconfig.json` |
| `vitest` | `^5.0.5` | Desarrollo | Pruebas (`npm test`) | `tests/*.test.ts` |
| `@vitest/coverage-v8` | `^5.0.5` | Desarrollo | Cobertura (`npm run test:coverage`) | `package.json` |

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
| `@angular/build`, `@angular/cli`, `@angular/compiler-cli` | `^22.2.4`, `^22.2.4`, `^22.2.0` | Desarrollo | `ng serve`, `ng build`, `ng test` | `angular.json` |
| `@tailwindcss/postcss`, `postcss`, `tailwindcss` | `^4.3.5`, `^8.5.33`, `^4.3.5` | Desarrollo | Generar el CSS de Tailwind | `.postcssrc.json`, `src/styles.css` |
| `@types/express`, `@types/node` | `^5.0.1`, `^22.12.0` | Desarrollo | Tipos | Compilador |
| `jsdom` | `^30.0.0` | Desarrollo | Navegador simulado en las pruebas | `ng test` |
| `prettier` | `^3.8.1` | Desarrollo | Formato de código (`.prettierrc`); no lo llama ningún *script* | — |
| `typescript` | `~6.0.2` | Desarrollo | Compilador | `tsconfig*.json` |
| `vitest` | `^5.0.0` | Desarrollo | Pruebas | `*.spec.ts` |

### Fichas de librerías importadas

Ya tienen ficha en la sección 3: [Express](#express), [MySQL y mysql2](#mysql-8-y-su-acceso-con-mysql2), [JWT / `jsonwebtoken`](#jwt-json-web-token), [Vitest](#vitest), [Tailwind CSS](#tailwind-css), [Angular SSR / `@angular/ssr`](#angular-ssr-renderizado-en-el-servidor) y [Angular](#angular).

#### `cors`

> **En una frase:** permite que una página de otro dominio llame a la API.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un *middleware* de Express que agrega las cabeceras CORS (`Access-Control-Allow-Origin`…) que el navegador exige para peticiones entre orígenes. |
| **¿Qué hace en CarWeb?** | Solo deja leer las respuestas al origen de `FRONTEND_ORIGIN` (por defecto `http://localhost:4200`). En desarrollo casi no se nota, porque el proxy de Angular hace que todo parezca del mismo origen. |
| **¿Cómo funciona?** | Responde las peticiones previas `OPTIONS` y agrega `Access-Control-Allow-Origin: <origen permitido>` a cada respuesta. Lo hace cumplir el navegador, no el servidor. |
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/server.ts:2` y `24`; probado en `tests/server.test.ts`. |
| **¿Qué pasa si se borra?** | Quitar la dependencia: falla el `import`. Quitar solo la línea: con el proxy todo sigue igual; sin proxy (frontend en otro dominio), el navegador bloquea las respuestas. |
| **¿Cómo se haría en otra tecnología?** | Con `flask-cors` en Flask, limitado al dominio propio. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/server.ts (líneas 23–24)
        this.server.use(helmet());
        this.server.use(cors({ origin: process.env["FRONTEND_ORIGIN"] || DEFAULT_FRONTEND_ORIGIN }));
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
| **¿Dónde y cómo se utiliza?** | `CarWebCode/backend/src/server.ts:3` y `23`; probado en `tests/server.test.ts`. |
| **¿Qué pasa si se borra?** | Quitar la dependencia: falla el `import` y no arranca. Quitar solo la línea: la app funciona igual, pero sin las cabeceras (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | Con `flask-talisman` en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/server.ts (líneas 21–23)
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
| **¿Dónde y cómo se utiliza?** | `middlewares/rateLimit.ts:9` y `28`; `routes/userRoutes.ts:16`, `routes/index.ts:49`, `routes/purchaseRequest.routes.ts:12`, `routes/SaleOffers.routes.ts:8`. Pruebas en `tests/login.test.ts` y `tests/flow4.integration.test.ts`. |
| **¿Qué pasa si se borra?** | Quitar la dependencia: falla el `import`. Quitar los limitadores: todo funciona, pero sin freno a la fuerza bruta ni al abuso (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | Con `Flask-Limiter` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/middlewares/rateLimit.ts (líneas 9–19)
export function createPublicWriteLimiter(options: Partial<Options> = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many requests from this device, please try again in a few minutes." },
    skip: (req) => req.method !== "POST" || process.env["NODE_ENV"] === "test",
    ...options,
  });
}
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

#### `dotenv`

> **En una frase:** lee el archivo `.env` y pone sus valores en `process.env`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una librería que carga variables de entorno desde un archivo de texto `CLAVE=valor`. |
| **¿Qué hace en CarWeb?** | Carga el puerto, los datos de MySQL y `JWT_SECRET` sin escribirlos en el código. |
| **¿Cómo funciona?** | `dotenv.config()` lee `.env` del directorio actual y copia cada línea a `process.env`, sin pisar variables que ya existan. |
| **¿Dónde y cómo se utiliza?** | `src/app.ts:9`, `src/conf/dbConnection.ts:3`, `src/conf/sequelize.connection.ts:4`. |
| **¿Qué pasa si se borra?** | Quitar la dependencia: falla el `import`. Quitar las llamadas: `process.env["PORT"]` queda `undefined`, la conexión a MySQL falla y el servidor termina con código 1. |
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

#### `sequelize`

> **En una frase:** un ORM que CarWeb solo usa para comprobar que MySQL responde al arrancar.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un ORM (*Object-Relational Mapper*) para Node.js: permite definir modelos y consultar sin escribir SQL. |
| **¿Qué hace en CarWeb?** | Solo `authenticate()` (probar la conexión) y `sync()` (que no hace nada porque no hay modelos). **Ninguna consulta pasa por Sequelize**; todas usan `mysql2`. |
| **¿Cómo funciona?** | `SequelizeConnection` crea una instancia con los datos del `.env`. `app.ts` llama `connect()` antes de levantar el servidor; si falla, el proceso termina. |
| **¿Dónde y cómo se utiliza?** | `src/conf/sequelize.connection.ts:8-36`, `src/app.ts:16`; *mock* en `tests/app.test.ts:9-18`. |
| **¿Qué pasa si se borra?** | Quitar la dependencia: falla el `import` y no arranca. Quitar la llamada a `connect()`: todo funciona igual, pero si MySQL está apagado el servidor arranca y cada petición responde 500. |
| **¿Cómo se haría en otra tecnología?** | Una consulta `SELECT 1` con el mismo *pool* de `mysql2` antes de `listen()`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/conf/sequelize.connection.ts (líneas 11–27)
  constructor() {
    this.sequelize = new Sequelize(DB_NAME!, DB_USER!, DB_PASSWORD, {
      host: DB_HOST!,
      port: Number(DB_PORT),
      dialect: "mysql",
      logging: NODE_ENVIRONMENT === "dev" ? console.log : false,
    });
  }
  // ...
  public async connect(): Promise<void> {
    await this.sequelize.authenticate();
    // ...
```

**Alternativa básica (mysql2 sin Sequelize):**

```ts
import { pool } from './conf/dbConnection.ts';

async function checkDatabase() {
  await pool.query('SELECT 1');
}
await checkDatabase(); // lanza error si MySQL no responde
```

#### `bcryptjs`

> **En una frase:** convierte contraseñas en un *hash* lento e irreversible.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una implementación en JavaScript puro del algoritmo bcrypt, que agrega una "sal" aleatoria y un costo configurable. |
| **¿Qué hace en CarWeb?** | Al registrar o cambiar contraseña: `bcrypt.hash(password, 10)`. Al iniciar sesión: `bcrypt.compare`. La tabla solo guarda `password_hash`. |
| **¿Cómo funciona?** | El costo 10 significa 2^10 rondas; eso hace lento probar millones de contraseñas. La sal va dentro del hash, por eso dos contraseñas iguales dan hashes distintos. |
| **¿Dónde y cómo se utiliza?** | `controllers/userController.ts:97`, `139`, `223` (hash) y `317` (compare). También en dos *scripts* sueltos que imprimen un hash: `controllers/ocupocontras.ts` y `backend/ocupocontras.js`. |
| **¿Qué pasa si se borra?** | Quitar la dependencia: falla el `import` y no arranca. Guardar la contraseña sin hash: el login seguiría funcionando, pero una fuga de la base expondría todas las contraseñas (fallo silencioso grave). |
| **¿Cómo se haría en otra tecnología?** | Con la librería `bcrypt` (o `argon2-cffi`) en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/controllers/userController.ts (líneas 315–335)
    if (
      !user ||
      !(await bcrypt.compare(password, user.password_hash))
    ) {
      res.status(401).json({
        ok: false,
        message: INVALID_CREDENTIALS
      });
      return;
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

#### `express-validator` (instalada, sin uso real)

> **En una frase:** una librería de validación que quedó en el proyecto pero no se usa.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un conjunto de *middleware* para Express que validan `body`, `param` y `query` con cadenas de reglas. |
| **¿Qué hace en CarWeb?** | **Nada en ejecución.** `validators/cars.validators.ts` define reglas, pero ningún archivo lo importa; además usa nombres viejos de campos (`VIN`, `Brand`). Las validaciones reales son las funciones a mano de `validators/`. |
| **¿Cómo funciona?** | Se pondría como *middleware* en la ruta y luego `validationResult(req)` diría si hubo errores. |
| **¿Dónde y cómo se utiliza?** | Solo `CarWebCode/backend/src/validators/cars.validators.ts:1-25`. |
| **¿Qué pasa si se borra?** | Quitar la dependencia: TypeScript marca error al compilar ese archivo, pero en tiempo de ejecución no cambia nada. Borrar también el archivo no afecta a CarWeb. |
| **¿Cómo se haría en otra tecnología?** | Con `pydantic` (ver la ficha de validadores en la sección 4). |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/validators/cars.validators.ts (líneas 1–9 y 23–25)
import {body, param, query} from "express-validator";

export const idParam = [
    param("id").isInt({ gt: 0}).withMessage("this id is not valid"),
];

const carFields = [
    body("VIN").notEmpty().withMessage("vin is required"),
    // ...
export const filterCarRules = [
    query("brand").optional().isString().withMessage("brand must be text").isLength({ max: 50 }).withMessage("brand must be at most 50 characters"),
```

**Alternativa básica (función a mano, como el resto de CarWeb):**

```ts
export function parseId(value: unknown): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new BadRequestError('this id is not valid');
  }
  return id;
}
```

#### `supertest`

> **En una frase:** hace peticiones HTTP a la app de Express sin abrir un puerto real.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una librería de pruebas que recibe una app de Express y permite encadenar `.get()`, `.set()`, `.send()` y revisar la respuesta. |
| **¿Qué hace en CarWeb?** | Prueba rutas completas (middleware, controlador, servicio) con la base reemplazada por *mocks*. |
| **¿Cómo funciona?** | Levanta la app en un puerto temporal en memoria, hace la petición y devuelve `status`, `headers` y `body`. Por eso `Server` configura Express en el constructor y solo escucha en `start()`. |
| **¿Dónde y cómo se utiliza?** | `tests/Appointments.test.ts`, `cars.test.ts`, `inventory.test.ts`, `managerData.test.ts`, `saleOffers.test.ts`, `server.test.ts`, `spareParts.test.ts`, `testDrives.test.ts`. |
| **¿Qué pasa si se borra?** | Esas 8 suites fallan al importar; la app no se ve afectada. |
| **¿Cómo se haría en otra tecnología?** | Con el `test_client()` de Flask en `pytest`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/tests/inventory.test.ts (líneas 43–52)
  it("rejects requests without a token", async () => {
    const res = await request(app).get("/api/v1/cars/getAllCars");
    expect(res.status).toBe(401);
  });

  it("rejects employees: only managers change the inventory", async () => {
    const res = await request(app).post("/api/v1/cars/createCar").set("Authorization", bearer("employee")).send(car);
    expect(res.status).toBe(403);
    expect(pool.execute).not.toHaveBeenCalled();
  });
```

**Alternativa básica (Flask `test_client`):**

```python
from app import app

def test_inventory_requires_token():
    client = app.test_client()
    res = client.get("/api/v1/cars/getAllCars")
    assert res.status_code == 401
```

#### `node:crypto` (módulo de Node.js)

> **En una frase:** genera el token secreto de cada cita, calcula su hash y da nombres aleatorios a las fotos.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Módulo incluido en Node.js con funciones criptográficas: números aleatorios seguros, hashes, cifrado. |
| **¿Qué hace en CarWeb?** | `randomBytes(32)` crea el token del enlace del cliente, `createHash("sha256")` calcula el hash que se guarda en `manage_token_hash` y `randomUUID()` da nombre a cada foto subida. |
| **¿Cómo funciona?** | `randomBytes` usa el generador aleatorio del sistema operativo (impredecible). SHA-256 es de un solo sentido: del hash no se puede volver al token. |
| **¿Dónde y cómo se utiliza?** | `utils/manageToken.ts:1-15` (lo usan `appointment.service.ts`, `purchaseRequest.service.ts`, `saleOffer.service.ts` y `trade.service.ts`) y `utils/photo.util.ts:1` y `47`; también en `tests/appointmentService.test.ts:1`. |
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

> **En una frase:** guarda y borra en disco las fotos de las ofertas de venta.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | La versión con promesas del módulo de archivos de Node.js. |
| **¿Qué hace en CarWeb?** | `mkdir`, `writeFile` y `rm` en la carpeta `uploads/cars` (ignorada por Git). |
| **¿Cómo funciona?** | `savePhotos` crea la carpeta si no existe y escribe cada foto con un nombre aleatorio (`<uuid>.jpg`), para que nadie pueda adivinar la foto de otro cliente. `deletePhotos` las borra con `force: true` si la transacción falla. La carpeta se puede cambiar con `PHOTOS_FOLDER` (las pruebas usan una temporal). |
| **¿Dónde y cómo se utiliza?** | `utils/photo.util.ts:2` y `43-59`; lo llama `services/saleOffer.service.ts:113` y `175`. |
| **¿Qué pasa si se borra el código que lo usa?** | La oferta de venta falla con 500 y no se puede ofrecer ningún auto. Sin `deletePhotos`, quedarían fotos huérfanas en disco tras cada error (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | Con `pathlib` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/utils/photo.util.ts (líneas 43–52)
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
| **¿Qué hace en CarWeb?** | Todo el estado de las pantallas son *signals*. Por ejemplo, `AuthService` expone `user`, `token`, `isEmployee` e `isManager` como *signals* de solo lectura. |
| **¿Cómo funciona?** | Un `signal` guarda un valor; un `computed` se recalcula solo cuando cambian los *signals* que lee. La plantilla se actualiza sola. `inject()` pide al inyector la instancia única de un servicio. |
| **¿Dónde y cómo se utiliza?** | En todos los archivos de `src/app/`; ejemplo en `services/auth.service.ts:35-50`. |
| **¿Qué pasa si se borra?** | No compila nada del frontend. |
| **¿Cómo se haría en otra tecnología?** | En JavaScript, con variables y una función que vuelve a dibujar cuando cambian. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/services/auth.service.ts (líneas 35–50)
  private readonly currentUser =
    signal<LoggedUser | null>(this.restoreUser());
  private readonly currentToken =
    signal<string | null>(this.restoreToken());
  readonly user = this.currentUser.asReadonly();
  readonly token = this.currentToken.asReadonly();
  readonly isEmployee = computed(
    () => isEmployeeRole(this.currentUser()?.role)
  );
  readonly isManager = computed(
    () => isManagerRole(this.currentUser()?.role)
  );
```

**Alternativa básica (JavaScript):**

```js
let user = JSON.parse(sessionStorage.getItem('carweb.user') ?? 'null');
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
| **¿Qué hace en CarWeb?** | Todos los servicios lo usan. Se configura con `withFetch()`, que usa `fetch` por debajo (requerido para el SSR). |
| **¿Cómo funciona?** | La petición sale solo cuando alguien se suscribe (o cuando `rxResource` lo hace). Un código 4xx o 5xx llega como `HttpErrorResponse`, que `apiErrorText` convierte en mensaje. |
| **¿Dónde y cómo se utiliza?** | `app.config.ts:16`; `services/*.ts`; `utils/http-error.ts:7-16`. |
| **¿Qué pasa si se borra?** | Si se quita `provideHttpClient`, al abrir cualquier página aparece el error `NullInjectorError: No provider for HttpClient`. |
| **¿Cómo se haría en otra tecnología?** | Con `fetch` del navegador. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/services/car.service.ts (líneas 13–26)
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
| **¿Dónde y cómo se utiliza?** | `app.routes.ts:5-123`, `app.config.ts:14`, `guards/`, `RouterLink` en las plantillas. |
| **¿Qué pasa si se borra?** | Sin `provideRouter`, `<router-outlet>` queda vacío y no se ve ninguna página. |
| **¿Cómo se haría en otra tecnología?** | Con varias páginas HTML separadas o con `location.hash` y un `switch`. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/app.routes.ts (líneas 33–40 y 84–90)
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
| **¿Dónde y cómo se utiliza?** | `components/appointment-modal/appointment-modal.component.ts:68-92`, `pages/sell-my-car/sell-my-car.component.ts:83-99`, `pages/manager-inventory/`, `pages/staff-management/`, `pages/employee-profile/`, `pages/spare-parts/`, `pages/login/`. |
| **¿Qué pasa si se borra?** | Error de compilación en esas 7 pantallas. Si se quitan solo los validadores, el backend sigue rechazando datos malos, pero el usuario ve el error más tarde. |
| **¿Cómo se haría en otra tecnología?** | Con atributos HTML (`required`, `maxlength`, `pattern`) y `form.checkValidity()`. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/components/appointment-modal/appointment-modal.component.ts (líneas 68–83)
  readonly appointmentForm = this.fb.group({
    clientName: ['', [
      Validators.required,
      Validators.maxLength(100)
    ]],
    clientPhone: ['', [
      Validators.required,
      Validators.pattern(/^[0-9+\-()\s]{7,15}$/)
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
| **¿Dónde y cómo se utiliza?** | `src/main.ts:1-6`, `src/main.server.ts`, `app.config.ts:15`. |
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
| **¿Dónde y cómo se utiliza?** | `services/auth.service.ts:53-59`, `services/appointment.service.ts:37-39`, `pages/manager-table/manager-table.component.ts:26-53`, `finalize` en casi todas las páginas. |
| **¿Qué pasa si se borra?** | `HttpClient` depende de RxJS: no compila el frontend. |
| **¿Cómo se haría en otra tecnología?** | Con promesas y `async/await`. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/services/auth.service.ts (líneas 52–60)
  login(credentials: LoginRequest): Observable<LoginResponse> {
    return this.userService.login(credentials).pipe(
      tap((response) => {
        if (response.user && response.token) {
          this.setSession(response.user, response.token);
        }
      })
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
  if (body.user && body.token) sessionStorage.setItem('carweb.token', body.token);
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

Esta sección baja al nivel de cada función. Las funciones con reglas de negocio llevan ficha; las auxiliares van en tablas cortas.

### 8.1 Middleware y errores

#### `authenticateToken`

> **En una frase:** revisa que la petición traiga un JWT válido y guarda quién es el usuario en `req.auth`.

**Firma:** `authenticateToken(req: Request, res: Response, next: NextFunction): void` — `CarWebCode/backend/src/middlewares/auth.middleware.ts:15`

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un *middleware* de autenticación: responde "¿quién eres?". |
| **¿Qué hace en CarWeb?** | Protege todas las rutas del personal (inventario, personal, citas del personal, movimientos, tablas del gerente). |
| **¿Cómo funciona?** | 1. Exige la cabecera `Authorization: Bearer <token>`; si no, 401. <br>2. Si falta el token o `JWT_SECRET`, 401. <br>3. `jwt.verify` revisa firma y vencimiento; si falla, 401 "Invalid or expired token". <br>4. Exige `sub` y `role`; guarda `req.auth = { userId, role }` en minúsculas y llama `next()`. |
| **¿Dónde y cómo se utiliza?** | `routes/Cars.routes.ts:9`, `userRoutes.ts:17-22`, `appointment.routes.ts:15-19`, `sparePart.routes.ts:20` y `26`, `managerData.routes.ts:7`. |
| **¿Qué pasa si se borra?** | Si se quita de las rutas, `requireManager` ve `req.auth` vacío y responde 403 a todos (nadie podría administrar). Si se quitaran ambos, cualquiera podría modificar el inventario y el personal. |
| **¿Cómo se haría en otra tecnología?** | Un decorador de Flask con `PyJWT`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/middlewares/auth.middleware.ts (líneas 39–58)
  try {
    const decoded = jwt.verify(token, secret);
    if (
      typeof decoded === "string" ||
      !decoded.sub ||
      typeof decoded.role !== "string"
    ) {
      // ... responde 401 "Invalid token"
    }
    req.auth = {
      userId: decoded.sub,
      // ...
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
        g.auth = {"user_id": data["sub"], "role": data["role"].lower()}; return view(*args, **kwargs)
    return wrapper
```

#### `requireManager` y `requireStaff`

> **En una frase:** revisan el rol que ya validó `authenticateToken`.

**Firmas:** `requireManager(req, res, next): void` — `auth.middleware.ts:67`; `requireStaff(req, res, next): void` — `auth.middleware.ts:82`

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | *Middleware* de autorización: responden "¿tienes permiso?". |
| **¿Qué hace en CarWeb?** | `requireManager` deja pasar solo a `manager`; `requireStaff`, a `employee` o `manager`. Si no, 403 con un mensaje claro. |
| **¿Cómo funciona?** | Leen `req.auth?.role` (que viene del token firmado, no del cuerpo) y comparan. Siempre van **después** de `authenticateToken`. |
| **¿Dónde y cómo se utiliza?** | Las mismas rutas que `authenticateToken`. |
| **¿Qué pasa si se borra?** | Sin `requireManager`, un empleado autenticado podría cambiar precios, borrar autos y crear gerentes (escalada de privilegios silenciosa). |
| **¿Cómo se haría en otra tecnología?** | Un decorador de Flask que revisa `g.auth["role"]`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/middlewares/auth.middleware.ts (líneas 67–80)
export function requireManager(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (req.auth?.role !== "manager") {
    res.status(403).json({
      error: "Access denied. Manager role required."
    });
    return;
  }
  // ...
```

**Alternativa básica (Flask):**

```python
from functools import wraps
from flask import g, abort

def require_manager(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        if g.get("auth", {}).get("role") != "manager":
            abort(403)
        return view(*args, **kwargs)
    return wrapper
```

#### `errorHandler` y `notFoundHandler`

> **En una frase:** convierten cualquier error o ruta inexistente en una respuesta JSON sin filtrar detalles internos.

**Firmas:** `notFoundHandler(_req, res): void` — `middlewares/errorHandler.ts:4`; `errorHandler(err: unknown, _req, res, _next): void` — `errorHandler.ts:19`

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El manejador de errores centralizado de Express (4 parámetros) y el manejador de "ruta no encontrada". |
| **¿Qué hace en CarWeb?** | Un `HttpError` sale con su código y mensaje (`{ error }`). Cualquier otro error se imprime en la consola del servidor y el cliente solo recibe 500 "Internal server error". |
| **¿Cómo funciona?** | Se registran al final (`server.ts:30-31`). En Express 5, si una función `async` lanza, Express llama a `errorHandler` sin `try/catch`. |
| **¿Dónde y cómo se utiliza?** | `server.ts:4` y `30-31`; atrapa los errores de los controladores delgados y de los validadores que lanzan. |
| **¿Qué pasa si se borra?** | Express usa su manejador por defecto: responde HTML con el error, y fuera de producción incluye el *stack trace* (filtración de información). El frontend ya no podría leer `error.error`. |
| **¿Cómo se haría en otra tecnología?** | `@app.errorhandler(Exception)` en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/middlewares/errorHandler.ts (líneas 4–31)
export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: "Route not found" });
}
// Express recognizes an error handler by its 4 parameters, so `_next` must stay.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
}
```

**Alternativa básica (Flask):**

```python
from flask import jsonify
from werkzeug.exceptions import HTTPException

@app.errorhandler(Exception)
def handle_error(error):
    if isinstance(error, HTTPException):
        return jsonify({"error": error.description}), error.code
    app.logger.exception(error)
    return jsonify({"error": "Internal server error"}), 500
```

### 8.2 Autenticación y personal

#### `loginUser`

> **En una frase:** valida correo y contraseña del personal y entrega un JWT.

**Firma:** `loginUser(req: Request, res: Response): Promise<void>` — `CarWebCode/backend/src/controllers/userController.ts:277`. Cuerpo: `{ email, password }`. Respuesta: `{ ok, message, token, user: { id, name, email, role } }`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El controlador de inicio de sesión. |
| **¿Qué hace en CarWeb?** | Única puerta de entrada del personal. No hay registro de clientes. |
| **¿Cómo funciona?** | 1. Antes pasa por `createLoginLimiter` (10 fallos por IP cada 15 min → 429). <br>2. 400 si falta correo o contraseña. <br>3. `SELECT` por correo con `?`, que también calcula `is_locked`. <br>4. Cuenta bloqueada → 423. <br>5. `bcrypt.compare`; si no hay usuario o no coincide, 401 con mensaje genérico y, si el usuario existe, suma un fallo (el tercero bloquea 15 min). <br>6. Acierto: reinicia el contador. <br>7. Si no hay `JWT_SECRET`, lanza error → 500. <br>8. `jwt.sign({ role }, secret, { subject, expiresIn: "8h" })`. |
| **¿Dónde y cómo se utiliza?** | `routes/userRoutes.ts:16`; lo llama `UserService.login` (`frontend/src/app/services/user.service.ts:21-23`). Pruebas en `tests/login.test.ts`. Ver también la ficha del [bloqueo de la cuenta](#bloqueo-de-la-cuenta-tras-3-intentos-fallidos). |
| **¿Qué pasa si se borra?** | La ruta queda sin controlador y el backend no compila; nadie del personal puede entrar y todo el portal queda inaccesible. |
| **¿Cómo se haría en otra tecnología?** | Una ruta Flask con `bcrypt.checkpw` y `jwt.encode`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/controllers/userController.ts (líneas 298–313)
    const [rows] = await pool.execute(
      `SELECT staff_id, name, email, password_hash, role,
              (locked_until IS NOT NULL AND locked_until > NOW()) AS is_locked
       FROM staff
       WHERE email = ?
       LIMIT 1`,
      [email.trim()]
    );
    const user = (rows as any[])[0];
    // A locked account is rejected before checking the password, even if it is right.
    if (user && Number(user.is_locked) === 1) {
      res.status(423).json({ ok: false, message: ACCOUNT_LOCKED });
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

**Otras funciones de `userController.ts`:**

| Función | Línea | Qué hace |
| --- | --- | --- |
| `isValidStaffInput(name, phone, email, role)` | 18 | Valida nombre ≤ 100, teléfono ≤ 15, correo con formato y rol `employee`/`manager`. |
| `databaseConflict(error): boolean` | 39 | `true` si MySQL respondió `ER_DUP_ENTRY` o `ER_ROW_IS_REFERENCED_2` (→ 409). |
| `listStaff(req, res)` | 48 | Lista personal; `?search` busca por nombre o id con `LIKE`. |
| `registerStaff(req, res)` | 77 | Valida, hace `bcrypt.hash(password, 10)` e inserta. 201 con `staffId`. |
| `updateStaff(req, res)` | 114 | Edita datos y rol; la contraseña solo si viene no vacía. |
| `getOwnStaff(req, res)` | 164 | Perfil del usuario del token (`req.auth.userId`). |
| `updateOwnStaff(req, res)` | 192 | Edita el perfil propio sin poder cambiar el rol. |
| `deleteStaff(req, res)` | 239 | `DELETE` físico; impide borrarse a sí mismo; 409 si tiene historial. |

### 8.3 Catálogo e inventario

#### `buildCatalogCondition` y `escapeLike`

> **En una frase:** arman el `WHERE` del catálogo público con filtros opcionales y sin riesgo de inyección.

**Firmas:** `escapeLike(value: string): string` — `repositories/carFilters.ts:19`; `buildCatalogCondition(filters: CarFilters, alias = "c"): SqlCondition` — `carFilters.ts:30`. Devuelve `{ where: string, params: unknown[] }`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un "constructor de condiciones" SQL: genera el texto con `?` y, aparte, la lista de valores. |
| **¿Qué hace en CarWeb?** | Define qué es "visible en el catálogo" y aplica marca exacta, modelo exacto y búsqueda libre por palabras. |
| **¿Cómo funciona?** | 1. Siempre: `status = ?` (`Available`), `In stock` y `sale_price IS NOT NULL`. <br>2. Agrega `brand = ?` y `model = ?` si vienen. <br>3. Por cada palabra de `search`, agrega `(brand LIKE ? OR model LIKE ?)` con `%palabra%`. <br>4. `escapeLike` antepone `\` a `%`, `_` y `\`. La intercalación `_ai_ci` ignora mayúsculas y acentos. |
| **¿Dónde y cómo se utiliza?** | `MySqlCarRepository.findAvailable` (`car.repository.ts:59`); `escapeLike` también en `sparePart.repository.ts:51`. |
| **¿Qué pasa si se borra?** | El repositorio no compila. Si se quita `escapeLike`, buscar `%` mostraría todos los autos (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | La misma función en Python devolviendo `(where, params)`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/repositories/carFilters.ts (líneas 36–52)
  const params: unknown[] = [CAR_STATUS.AVAILABLE];
  if (filters.brand) {
    conditions.push(`${alias}.brand = ?`);
    params.push(filters.brand);
  }
  if (filters.model) {
    conditions.push(`${alias}.model = ?`);
    params.push(filters.model);
  }
  for (const word of (filters.search ?? "").split(/\s+/).filter(Boolean)) {
    const pattern = `%${escapeLike(word)}%`;
    // ...
```

**Alternativa básica (Python):**

```python
import re

def escape_like(value):
    return re.sub(r"([\\%_])", r"\\\1", value)

def build_catalog_condition(filters):
    where = ["status = ?", "inventory_status = 'In stock'", "sale_price IS NOT NULL"]
    params = ["Available"]
    for word in (filters.get("search") or "").split():
        where.append("(brand LIKE ? ESCAPE '\\' OR model LIKE ? ESCAPE '\\')")
        params += [f"%{escape_like(word)}%"] * 2
    return " AND ".join(where), params
```

#### `CarsController.updatePrice` y `hasOperationInProgress`

> **En una frase:** cambian el precio de un auto o lo protegen mientras se está vendiendo.

**Firmas:** `hasOperationInProgress(carId: number): Promise<boolean>` — `controllers/Cars.Controller.ts:65`; `updatePrice(req, res)` — `Cars.Controller.ts:188`. Cuerpo: `{ salePrice: number, confirmLowerSalePrice?: boolean }`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Reglas del inventario del gerente. |
| **¿Qué hace en CarWeb?** | `updatePrice` exige confirmación para vender por debajo del costo. `hasOperationInProgress` bloquea cambio de estado y baja si hay una operación activa. |
| **¿Cómo funciona?** | `readPrice` acepta números > 0 con hasta 2 decimales y dentro de `DECIMAL(12,2)`. Luego lee `purchase_price`; si el nuevo precio es menor y no viene `confirmLowerSalePrice: true`, responde 400. `hasOperationInProgress` hace `SELECT ... WHERE car_id = ? AND is_active = TRUE LIMIT 1`. |
| **¿Dónde y cómo se utiliza?** | Rutas `PATCH /cars/updatePrice/:id`, `PUT /cars/updateCar/:id` y `DELETE /cars/deleteCar/:id`; pantalla `manager-inventory` (`savePrice`, `remove`). |
| **¿Qué pasa si se borra?** | Sin la confirmación, un error de dedo podría poner un auto a precio de pérdida. Sin `hasOperationInProgress`, se podría dar de baja un auto en plena venta. |
| **¿Cómo se haría en otra tecnología?** | Una ruta Flask con las mismas dos consultas. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/controllers/Cars.Controller.ts (líneas 199–214)
            const [cars] = await pool.execute<RowDataPacket[]>(
                "select purchase_price from cars where car_id = ? and inventory_status = 'In stock'",
                [id],
            );
            // ...
            const purchasePrice = toNumber(cars[0]["purchase_price"]);
            if (purchasePrice !== null && price < purchasePrice && confirmLowerSalePrice !== true) {
                res.status(400).json({ message: "the sale price is lower than the purchase price, confirm it to continue" });
                return;
            }

            await pool.execute("update cars set sale_price = ? where car_id = ?", [price, id]);
```

**Alternativa básica (Flask):**

```python
@app.patch("/api/v1/cars/updatePrice/<int:car_id>")
@authenticate
@require_manager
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

#### `ManagerDataController.list`

> **En una frase:** muestra al gerente una de 8 tablas, sin permitir elegir columnas ni tablas arbitrarias.

**Firma:** `list = async (req: Request, res: Response): Promise<void>` — `controllers/managerData.controller.ts:52`. El constructor recibe `query: (sql: string) => Promise<RowDataPacket[]>` (`47-50`).

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un lector genérico de tablas con **lista blanca**. |
| **¿Qué hace en CarWeb?** | Alimenta `/manager/data/:table` (movimientos, citas, pruebas, inspecciones, operaciones, documentos, contratos y recibos). |
| **¿Cómo funciona?** | Busca `req.params.table` en `managerDataTables`; si no está, 404. El nombre de la tabla y las columnas salen del objeto fijo, nunca del usuario, así que no hay inyección aunque el SQL se arme con texto. |
| **¿Dónde y cómo se utiliza?** | `routes/managerData.routes.ts:7`; se crea en `routes/index.ts:97-101` con una función que usa `pool.execute`. |
| **¿Qué pasa si se borra?** | Las 8 tarjetas de "Database records" del portal del gerente muestran "Could not load table data.". |
| **¿Cómo se haría en otra tecnología?** | Un diccionario de tablas permitidas en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/controllers/managerData.controller.ts (líneas 52–65)
  list = async (req: Request, res: Response): Promise<void> => {
    const table = Object.entries(managerDataTables)
      .find(([key]) => key === req.params["table"])?.[1];
    if (!table) {
      res.status(404).json({ message: "Table not found." });
      return;
    }
    const columns = table.columns.map((column) => `\`${column}\``).join(", ");
    try {
      const rows = await this.query(
        `SELECT ${columns} FROM \`${table.name}\` ORDER BY \`${table.orderBy}\``
      );
```

**Alternativa básica (Flask):**

```python
TABLES = {
    "appointments": ("appointments", ["appointment_id", "client_name", "status"]),
    "receipts": ("receipts", ["receipt_number", "trade_id", "amount"]),
}
@app.get("/api/v1/manager/data/<key>")
@authenticate
@require_manager
def manager_table(key):
    if key not in TABLES: return {"message": "Table not found."}, 404
    name, cols = TABLES[key]
    rows = db.execute(f"SELECT {', '.join(cols)} FROM {name}").fetchall()
    return {"table": name, "columns": cols, "rows": [list(r) for r in rows]}
```

**Funciones auxiliares de catálogo e inventario:**

| Nombre | Archivo | Qué hace |
| --- | --- | --- |
| `CarService.listAvailable(page, filters): Promise<PaginatedDto<CarSummaryDto>>` | `services/car.service.ts:12` | Calcula `offset` y `totalPages`. |
| `CarService.getById(id): Promise<CarDetailDto>` | `car.service.ts:26` | 404 si no existe; agrega `isAvailable`. |
| `MySqlCarRepository.findAvailable(filters, limit, offset)` | `repositories/car.repository.ts:58` | Dos consultas: página y `COUNT(*)`; la primera foto como `photoUrl`. |
| `MySqlCarRepository.findById(id)` | `car.repository.ts:89` | Detalle sin campos internos; fotos con `isMain`. |
| `parsePage`, `parseCarId`, `parseCarFilters` | `validators/car.ts:15`, `19`, `36` | Página e id positivos; filtros de máximo 100 caracteres. |
| `readInventoryCar(body): InventoryCarInput \| string` | `validators/inventoryCar.ts:57` | Valida los 18 campos del auto. |
| `readPrice(value): number \| null` | `inventoryCar.ts:47` | Número > 0, 2 decimales, tope de `DECIMAL(12,2)`. |
| `toInventoryCar(row)` | `controllers/Cars.Controller.ts:27` | Fila `snake_case` → objeto `camelCase`. |
| `CarsController.getAllCars`, `getCarsById`, `createCar`, `updateCar`, `deleteCar`, `filterCars` | `Cars.Controller.ts:81`, `95`, `116`, `144`, `223`, `247` | CRUD del inventario (ver 6.2). |

### 8.4 Citas

#### `AppointmentService.create`

> **En una frase:** crea la cita, genera su token secreto y traduce los errores del repositorio.

**Firma:** `create(input: CreateAppointmentDto): Promise<AppointmentResponseDto>` — `services/appointment.service.ts:15`. Devuelve `{ appointmentId, status: "Pending", manageToken }`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El caso de uso "agendar cita". |
| **¿Qué hace en CarWeb?** | Es el único lugar donde el token existe en claro; se devuelve una sola vez. |
| **¿Cómo funciona?** | 1. `createManageToken()` (`utils/manageToken.ts:12`) genera 32 bytes aleatorios (64 caracteres hex) y su SHA-256; la misma función usa la solicitud de compra. <br>2. Llama al repositorio solo con el hash. <br>3. Traduce `CAR_NOT_FOUND` → 404, `CAR_NOT_AVAILABLE` y `DUPLICATE_APPOINTMENT` → 409, `ER_DUP_ENTRY` → 409. |
| **¿Dónde y cómo se utiliza?** | `AppointmentController.create` (`controllers/appointment.controller.ts:12-22`). |
| **¿Qué pasa si se borra?** | `POST /appointments` no compila; ningún cliente puede agendar ni ofrecer su auto (la oferta necesita una cita). |
| **¿Cómo se haría en otra tecnología?** | Una función Python con `secrets` y `hashlib`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/appointment.service.ts (líneas 21–40)
    try {
      const appointmentId = await this.repository.create(
        input,
        manageTokenHash
      );
      return {
        appointmentId,
        status: "Pending",
        manageToken,
      };
    } catch (error) {
      // ...
```

**Alternativa básica (Python):**

```python
import hashlib, secrets

def create_appointment(repository, data):
    token = secrets.token_hex(32)
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    try:
        appointment_id = repository.create(data, token_hash)
    except CarNotFound:
        raise NotFoundError("Car not found")
    return {"appointmentId": appointment_id, "status": "Pending", "manageToken": token}
```

#### `MySqlAppointmentRepository.create`

> **En una frase:** inserta la cita dentro de una transacción después de revisar auto y horario.

**Firma:** `create(appointment: CreateAppointmentDto, manageTokenHash: string): Promise<number>` — `repositories/appointment.repository.ts:56`. Devuelve el `appointment_id`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El acceso a datos del caso "agendar cita". |
| **¿Qué hace en CarWeb?** | Garantiza que el auto exista y esté disponible, y que el cliente no tenga otra cita activa a la misma hora. |
| **¿Cómo funciona?** | 1. `beginTransaction`. <br>2. Si hay `carId`: `SELECT ... FOR UPDATE` del auto; si no existe, `CAR_NOT_FOUND`. <br>3. Busca cita `Pending` o `Confirmed` del mismo correo y hora; si hay, `DUPLICATE_APPOINTMENT`. <br>4. Si el auto no está `Available`, `CAR_NOT_AVAILABLE`. <br>5. `INSERT` y `commit`; en error, `rollback`; siempre `release`. |
| **¿Dónde y cómo se utiliza?** | `AppointmentService.create`. |
| **¿Qué pasa si se borra?** | No compila el servicio. Sin el `FOR UPDATE`, dos peticiones simultáneas podrían pasar ambas la revisión. |
| **¿Cómo se haría en otra tecnología?** | Python + `sqlite3` con `BEGIN IMMEDIATE` para bloquear la base durante la revisión. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/repositories/appointment.repository.ts (líneas 63–81)
      await connection.beginTransaction();
      // A sale evaluation may have no car yet; any other appointment needs an available one.
      let car: CarAvailabilityRow | undefined;
      if (appointment.carId !== null) {
        const [cars] = await connection.execute<CarAvailabilityRow[]>(
          `SELECT car_id, status
           FROM cars
           WHERE car_id = ?
           FOR UPDATE`,
          [appointment.carId]
        );
        // ...
```

**Alternativa básica (Python + sqlite3):**

```python
def create(db, data, token_hash):
    db.execute("BEGIN IMMEDIATE")  # bloquea escrituras de otros hasta COMMIT
    try:
        car = db.execute("SELECT status FROM cars WHERE car_id = ?", (data["carId"],)).fetchone()
        if car is None or car[0] != "Available":
            raise ValueError("CAR_NOT_AVAILABLE")
        cur = db.execute("INSERT INTO appointments (client_email, car_id, manage_token_hash, appointment_datetime)"
                         " VALUES (?, ?, ?, ?)", (data["clientEmail"], data["carId"], token_hash, data["datetime"]))
        db.commit()
        return cur.lastrowid
    except Exception:
        db.rollback(); raise
```

#### `MySqlAppointmentRepository.updateStatus`

> **En una frase:** confirma, rechaza o cancela una cita en una sola sentencia que también valida la transición.

**Firma:** `updateStatus(appointmentId: number, status: AppointmentStatusAction, staffId: number, reason?: string): Promise<boolean>` — `appointment.repository.ts:182`. Devuelve `true` si cambió una fila.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una "máquina de estados" escrita en el `WHERE` de un `UPDATE`. |
| **¿Qué hace en CarWeb?** | Guarda quién decidió (`decision_by`), el motivo y, al confirmar, asigna al empleado responsable si no había. Al rechazar o cancelar, también cancela la operación ligada y libera el auto apartado (D9). |
| **¿Cómo funciona?** | El `UPDATE` solo afecta la fila si el estado actual permite el cambio: de `Pending` a cualquiera de los tres, o de `Confirmed` a `Cancelled`. Si `affectedRows` es 0, el servicio responde 409. Todo corre dentro de `withTransaction`, para que el cambio de la cita y la cancelación de la operación (`cancelLinkedTrade`) se guarden juntos. |
| **¿Dónde y cómo se utiliza?** | `AppointmentService.updateStatus` (`services/appointment.service.ts:67-94`), que antes exige motivo para rechazar o cancelar. Ruta `PATCH /appointments/:id/status`. |
| **¿Qué pasa si se borra?** | La bandeja del personal no puede decidir citas. Si se quita la condición de estado, se podría "confirmar" una cita ya cancelada. |
| **¿Cómo se haría en otra tecnología?** | El mismo `UPDATE ... WHERE status = ...` desde Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/repositories/appointment.repository.ts (líneas 192–222)
        `UPDATE appointments
         SET
           status = ?,
           -- ...
         WHERE appointment_id = ?
           AND (
             (status = 'Pending'
               AND ? IN ('Confirmed', 'Rejected', 'Cancelled'))
             OR
             (status = 'Confirmed' AND ? = 'Cancelled')
      // ...
        await cancelLinkedTrade(conn, appointmentId);
```

**Alternativa básica (Python):**

```python
def update_status(db, appointment_id, status, staff_id, reason=None):
    with db:
        cur = db.execute(
            """UPDATE appointments SET status = ?, decision_by = ?, cancel_reason = ?
               WHERE appointment_id = ?
                 AND ((status = 'Pending' AND ? IN ('Confirmed','Rejected','Cancelled'))
                   OR (status = 'Confirmed' AND ? = 'Cancelled'))""",
            (status, staff_id, reason, appointment_id, status, status))
    return cur.rowcount > 0
```

#### `AppointmentsController.modifyAppointment` y `cancelAppointment`

> **En una frase:** el autoservicio del cliente para mover o cancelar su cita con el token.

**Firmas:** `modifyAppointment(req, res)` — `controllers/Appointments.controller.ts:85`, cuerpo `{ token, newDatetime: "YYYY-MM-DD HH:MM" }`; `cancelAppointment(req, res)` — `Appointments.controller.ts:230`, cuerpo `{ token, confirm: true, reason? }`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Dos controladores con SQL propio, cada uno dentro de una transacción. |
| **¿Qué hace en CarWeb?** | Cumple US-07 y US-08: cambio, notificación al empleado y bitácora se guardan juntos o no se guarda nada. |
| **¿Cómo funciona?** | 1. Valida id, token, formato y fecha real (rechaza `2026-02-31`). <br>2. `SELECT ... WHERE manage_token_hash = SHA2(?, 256) FOR UPDATE`. <br>3. 404 si no coincide; 409 si el estado no es `Pending` o `Confirmed`. <br>4. Modificar: 409 si faltan menos de 2 h o el horario está ocupado (mismo cliente, auto o empleado); 422 si es una cita de compra y la nueva fecha pasa el fin de la reserva (D3). <br>5. Cancelar: también cancela la operación ligada con `cancelLinkedTrade` (D9). <br>6. `UPDATE`, `INSERT notifications` (si hay empleado) e `INSERT appointment_logs`; `commit`. |
| **¿Dónde y cómo se utiliza?** | Rutas de `routes/Appointments.routes.ts:10-11`; pantalla `manage-appointment` (`modify` y `cancel`). |
| **¿Qué pasa si se borra?** | El cliente ya no puede administrar su cita; solo el personal podría cambiarla. |
| **¿Cómo se haría en otra tecnología?** | Una ruta Flask con `with db:` y las mismas consultas. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/controllers/Appointments.controller.ts (líneas 163–170 y 179–187)
            const previousSlot: string = appointment["appointment_datetime"];
            const previousDate = new Date(previousSlot.replace(" ", "T"));
            if (previousDate.getTime() - Date.now() < TWO_HOURS) {
                await connection.rollback();
                res.status(409).json({ message: "appointments cannot be changed less than 2 hours before, please call the dealership" });
                return;
            }
            // ...
            const [taken] = await connection.execute<RowDataPacket[]>(
                "select appointment_id from appointments where appointment_datetime = ? and appointment_id <> ? and (client_email = ? or (status in ('Pending', 'Confirmed') and (car_id = ? or employee_id = ?)))",
                [newSlot, id, appointment["client_email"], appointment["car_id"], appointment["employee_id"]],
            );
```

**Alternativa básica (Flask):**

```python
@app.patch("/api/v1/appointments/<int:aid>/cancel")
def cancel(aid):
    body = request.get_json() or {}
    if body.get("confirm") is not True: return {"message": "the cancellation must be confirmed"}, 400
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
| `parseCreateAppointment(body): CreateAppointmentDto` | `validators/appointment.ts:113` | Valida nombre, teléfono, correo, tipo, auto y fecha. |
| `parseDatetime(value, field): string` | `validators/appointment.ts:30` | Fecha real, futura, ≤ 30 días y en horario de atención. |
| `parseRescheduleAppointment(body)` | `validators/appointment.ts:178` | Valida solo la nueva fecha. |
| `AppointmentService.listAll()` / `reschedule(id, input)` | `services/appointment.service.ts:64`, `95` | Listar todas; reprogramar (409 si no se puede). |
| `MySqlAppointmentRepository.listAll()` | `repositories/appointment.repository.ts:135` | `JOIN` con auto y empleado, más recientes primero. |
| `MySqlAppointmentRepository.reschedule(id, datetime)` | `appointment.repository.ts:226` | `UPDATE ... LEFT JOIN` que solo cambia si el cliente no tiene otra cita a esa hora. |
| `AppointmentsController.getManagedAppointment(req, res)` | `Appointments.controller.ts:22` | Cita + `canModify`, `canCancel` y la oferta de venta. |
| `toSqlDatetime(date): string` | `Appointments.controller.ts:11` | `Date` → `YYYY-MM-DD HH:MM:00`. |
| `AppointmentController.updateStatus` / `reschedule` | `controllers/appointment.controller.ts:33`, `75` | Validan id, estado permitido y motivo; usan `req.auth.userId`. |

### 8.5 Compra-venta y motor de precios

#### `calculatePrice` (motor de precios)

> **En una frase:** la única función que calcula precios en CarWeb; recibe todos los datos y devuelve el desglose.

**Firma:** `calculatePrice(input: PriceInput, config: PricingConfig = PRICING): PriceBreakdown` — `backend/src/services/pricing.engine.ts:66`. Lanza `PriceNotAvailableError` (422).

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una **función pura**: con los mismos datos siempre da el mismo resultado y no lee ni escribe nada externo (base, reloj, red). |
| **¿Qué hace en CarWeb?** | Calcula el precio de compra (US-09), la estimación de venta (US-10) y el desglose que se muestra (US-11). |
| **¿Cómo funciona?** | 1. Rechaza un precio base nulo o ≤ 0. <br>2. Convierte a centavos. <br>3. Resta kilometraje (por cada 1 000 km sobre lo esperado, con tope) y llantas o daños. <br>4. En compra suma cargo administrativo y financiamiento, o resta el descuento de contado; en venta resta el margen de la agencia. <br>5. Si el final no es positivo, lanza 422. <br>6. Regresa a pesos y marca `isEstimate` en ventas. |
| **¿Dónde y cómo se utiliza?** | `PricingService.quoteCar`, `estimateOffer` y `recalculateForTrade` (`services/pricing.service.ts:51`, `73`, `109`); reglas en `config/pricing.ts:8-38`. |
| **¿Qué pasa si se borra?** | No compilan `PricingService` ni la compra ni la venta. Si se cambia una regla de `config/pricing.ts`, cambian todos los precios sin aviso, aunque las pruebas U4.x lo detectarían. |
| **¿Cómo se haría en otra tecnología?** | La misma función en Python con `Decimal` o enteros en centavos. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/pricing.engine.ts (líneas 76–83 y 110–117)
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
    throw new PriceNotAvailableError();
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

#### `PurchaseRequestService.requestPurchase` y `reserveCar`

> **En una frase:** aparta un auto 72 horas y crea toda la solicitud de compra en una sola transacción.

**Firmas:** `requestPurchase(input: PurchaseRequestInput): Promise<PurchaseRequestResult>` — `services/purchaseRequest.service.ts:82`; `reserveCar(conn: PoolConnection, carId: number): Promise<boolean>` — `repositories/trade.repository.ts:281`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El caso de uso "solicitar comprar un auto" (US-09). |
| **¿Qué hace en CarWeb?** | Calcula el precio, aparta el auto, asigna empleado y crea cita, operación, desglose, documentos y notificación; devuelve el token del enlace una sola vez. |
| **¿Cómo funciona?** | Ver los pasos en [6.4](#64-flujo-4-solicitud-de-compra-venta-y-precio). La clave es `reserveCar`: un `UPDATE ... WHERE status = 'Available'` devuelve `true` solo si cambió 1 fila. Como MySQL bloquea la fila al actualizarla, dos peticiones simultáneas para el mismo auto se procesan una tras otra, y la segunda encuentra el auto ya `Reserved`. |
| **¿Dónde y cómo se utiliza?** | `PurchaseRequestController.create` (`controllers/purchaseRequest.controller.ts:24`); se arma en `routes/index.ts:46-53`. |
| **¿Qué pasa si se borra?** | `POST /purchase-requests` no compila. Sin el `WHERE status = 'Available'`, dos clientes podrían apartar el mismo auto (la UNIQUE de `active_car_id` lo frenaría, pero con un error menos claro). |
| **¿Cómo se haría en otra tecnología?** | El mismo `UPDATE` condicional desde Python, revisando `cursor.rowcount`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/purchaseRequest.service.ts (líneas 92–108)
      result = await withTransaction(this.pool, async (conn) => {
        // The price is always calculated here (404 if the car is not Available, 422 without a base price).
        const breakdown = await this.pricing.quoteCar(input.carId, input.paymentMethod, conn);
        // ...
        // ONE conditional update: if another customer got the car first, 0 rows change.
        // It also locks the car's row, so requests for the same car go one at a time from here.
        if (!(await this.trades.reserveCar(conn, input.carId))) {
          throw new ConflictError(MSG_CAR_TAKEN);
        }
        if (await this.trades.isSlotTaken(conn, input.clientEmail, input.carId, input.appointmentDatetime)) {
          throw new ConflictError(MSG_SLOT_TAKEN);
        }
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

**Firma:** `cancelLinkedTrade(conn: PoolConnection, appointmentId: number): Promise<LinkedTradeCancelled | null>` — `repositories/trade.repository.ts:137`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una función que recibe la conexión de una transacción ya abierta, para que su trabajo se confirme o se deshaga junto con el de quien la llama. |
| **¿Qué hace en CarWeb?** | Evita operaciones "huérfanas": si la cita ya no existe, la operación se cancela y un auto apartado vuelve al catálogo. |
| **¿Cómo funciona?** | Busca la operación activa de la cita con `FOR UPDATE`; la marca `Cancelled` e inactiva y, si era compra, ejecuta `UPDATE cars SET status = 'Available' WHERE ... AND status = 'Reserved'`. Devuelve si liberó el auto. |
| **¿Dónde y cómo se utiliza?** | Cancelación del cliente (`controllers/Appointments.controller.ts:288`), rechazo o cancelación del personal (`repositories/appointment.repository.ts:218-221`) y cancelación de la solicitud (`services/trade.service.ts:105`). |
| **¿Qué pasa si se borra?** | No compilan esos tres archivos. Sin la llamada, una cita cancelada dejaría el auto `Reserved` hasta que la tarea de 72 h lo liberara (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | Una función Python que recibe el cursor de la transacción. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/repositories/trade.repository.ts (líneas 147–158)
  const tradeId = Number(row["trade_id"]);
  const carId = num(row["car_id"]);
  await conn.execute("UPDATE trades SET status = 'Cancelled', is_active = FALSE WHERE trade_id = ?", [tradeId]);
  let carReleased = false;
  if (row["trade_type"] === "Purchase" && carId !== null) {
    const [result] = await conn.execute<ResultSetHeader>(
      "UPDATE cars SET status = 'Available' WHERE car_id = ? AND status = 'Reserved'",
      [carId],
    );
    carReleased = result.affectedRows === 1;
  }
  return { tradeId, tradeType: row["trade_type"], carId, carReleased };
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

#### `SaleOfferService.offer`

> **En una frase:** convierte la oferta aceptada del cliente en un auto, una operación de venta y su papeleo, todo o nada.

**Firma:** `offer(input: SaleOfferInput): Promise<SaleOfferResult>` — `services/saleOffer.service.ts:80`. Respuesta 201: `{ message, tradeId, carId, status, estimatedPrice, label, breakdown, documents }`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El caso de uso "ofrecer mi auto en venta" (US-10). Antes esta lógica estaba en el controlador; ahora vive en un servicio. |
| **¿Qué hace en CarWeb?** | Crea la solicitud de venta y avisa a un empleado. |
| **¿Cómo funciona?** | 1. Exige `acceptEstimate: true` y revisa las fotos. <br>2. Recalcula la estimación (no confía en el navegador). <br>3. En una transacción: cita válida por hash del token, límite de 3 operaciones, empleado, fotos en disco, auto, operación, desglose, 5 documentos, notificación y bitácora. <br>4. Si algo falla, borra las fotos (una transacción no puede deshacer archivos). <br>5. Después del `COMMIT`, correos y log. |
| **¿Dónde y cómo se utiliza?** | `SaleOffersController.createOffer` (`controllers/SaleOffers.controller.ts:43-62`). |
| **¿Qué pasa si se borra?** | El paso 3 de "Sell my car" no compila. Sin el `deletePhotos` del `catch`, cada error dejaría fotos huérfanas en `uploads/cars`. |
| **¿Cómo se haría en otra tecnología?** | Una función Python con `with db:` y un `try/except` que borre los archivos. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/saleOffer.service.ts (líneas 80–88 y 173–178)
  async offer(input: SaleOfferInput): Promise<SaleOfferResult> {
    if (input.acceptEstimate !== true) {
      throw new BadRequestError("The estimate must be accepted to create the sale request.");
    }
    const photos = this.checkPhotos(input.photos);
    // Calculated again here: a price sent by the browser is never trusted.
    const estimate = await this.estimate(input.car);
    // ...
      // Nothing was saved in the database, so the photos go too.
      await deletePhotos(saved);
      if (isDuplicateEntry(error, "vin")) throw new ConflictError("A car with this VIN is already registered.");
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

#### `SaleOffersController.updateListingPrice`

> **En una frase:** deja al cliente pedir más por su auto, con tope y con tiempo de espera.

**Firma:** `updateListingPrice(req, res)` — `controllers/SaleOffers.controller.ts:67`. Cuerpo: `{ token, listingPrice: number }`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El único controlador del módulo de ventas que todavía tiene SQL propio. |
| **¿Qué hace en CarWeb?** | Permite subir el precio pedido hasta 10 % sobre la estimación, una vez cada 24 horas. |
| **¿Cómo funciona?** | 1. Precio numérico ≥ 20 000 con 2 decimales. <br>2. Une operación y cita comparando `SHA2(token)`, con `FOR UPDATE`. <br>3. Calcula `in_cooldown` **en MySQL**, con el mismo reloj que guardó `last_price_edit`. <br>4. 409 si no está `In progress` o está en espera; 400 si supera el tope. <br>5. `UPDATE`, notificación y bitácora; `COMMIT`. |
| **¿Dónde y cómo se utiliza?** | `routes/SaleOffers.routes.ts:9`; `ManageAppointmentComponent.changeListingPrice` (`manage-appointment.component.ts:137`). |
| **¿Qué pasa si se borra?** | El cliente no puede cambiar su precio pedido; la sección responde 404. |
| **¿Cómo se haría en otra tecnología?** | Flask con la misma consulta de espera. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/controllers/SaleOffers.controller.ts (líneas 92–96 y 115–118)
            //in_cooldown uses the database clock, the same one that saved last_price_edit
            const [rows] = await connection.execute<RowDataPacket[]>(
                "select t.trade_type, t.status, t.is_active, t.estimated_price, t.listing_price, t.employee_id, a.client_email, t.last_price_edit > NOW() - INTERVAL ? HOUR as in_cooldown from trades t join appointments a on a.appointment_id = t.appointment_id where t.trade_id = ? and a.manage_token_hash = SHA2(?, 256) for update",
                [PRICE_COOLDOWN_HOURS, id, token.trim()],
            );
            // ...
            const estimate = Number(trade["estimated_price"]);
            const maxPrice = Math.round(estimate * MAX_ABOVE_ESTIMATE * 100) / 100;
            if (listingPrice > maxPrice) {
                await connection.rollback();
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

**Firma:** `checkPhoto(dataUrl: unknown): Photo | PhotoProblem` — `utils/photo.util.ts:18`. `PhotoProblem = "too-large" | "invalid"`. `readPhoto` (`photo.util.ts:36`) es la misma revisión, pero devuelve `null`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una revisión de archivos subidos por sus "números mágicos" (primeros bytes). |
| **¿Qué hace en CarWeb?** | Evita que alguien suba un ejecutable o un HTML renombrado como `.jpg`. Una foto de más de 5 MB da 413 y una falsa da 400. |
| **¿Cómo funciona?** | 1. Exige `data:image/(jpeg\|jpg\|png);base64,...`. <br>2. Decodifica a `Buffer`; vacío → `invalid`, más de 5 MB → `too-large`. <br>3. JPG empieza con `FF D8 FF`; PNG con `89 50 4E 47`. |
| **¿Dónde y cómo se utiliza?** | `SaleOfferService.checkPhotos` (`services/saleOffer.service.ts:186`); `savePhotos` guarda con `randomUUID()` (`photo.util.ts:43-52`). Probado en `tests/carOffer.test.ts` y T4.10–T4.11. |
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

**Firma:** `withTransaction<T>(pool: Pool, work: (conn: PoolConnection) => Promise<T>): Promise<T>` — `utils/transaction.ts:7`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una función de orden superior: recibe otra función (`work`) y la ejecuta dentro de una transacción. |
| **¿Qué hace en CarWeb?** | El código del Flujo 4 la usa en lugar de repetir el patrón `getConnection / beginTransaction / commit / rollback / release` (que sí se repite a mano en los módulos anteriores). |
| **¿Cómo funciona?** | Si `work` termina, hace `commit` y devuelve su resultado; si lanza, hace `rollback` y vuelve a lanzar el error; en `finally` siempre libera la conexión. |
| **¿Dónde y cómo se utiliza?** | `purchaseRequest.service.ts:92`, `saleOffer.service.ts:92`, `trade.service.ts:104`, `pricing.service.ts:105`, `appointment.repository.ts:190`. |
| **¿Qué pasa si se borra?** | No compilan esos 5 archivos. Si se olvidara el `release`, el *pool* de 10 conexiones se agotaría y el backend se colgaría. |
| **¿Cómo se haría en otra tecnología?** | Con `with conexión:` en Python, que hace lo mismo. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/utils/transaction.ts (líneas 7–20)
export async function withTransaction<T>(pool: Pool, work: (conn: PoolConnection) => Promise<T>): Promise<T> {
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

#### `enqueueMail` y `LogMailer`

> **En una frase:** manda correos en segundo plano y con reintentos; hoy solo los escribe en el log.

**Firmas:** `enqueueMail(message: MailMessage): void` — `services/mailer.ts:61`; `sendWithRetry(mailer, message, attempts = 3, delayMs = 500)` — `mailer.ts:40`; `setMailer(mailer: Mailer)` — `mailer.ts:33`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una cola de correos simple en memoria, con una interfaz `Mailer` que se puede cambiar. |
| **¿Qué hace en CarWeb?** | Avisa al cliente, al empleado y a los gerentes. **No hay servidor de correo**: `LogMailer` solo escribe el destinatario enmascarado (`s***@example.com`) y el asunto. |
| **¿Cómo funciona?** | `enqueueMail` lanza `sendWithRetry` sin esperar (3 intentos, esperando más tras cada falla). Si falla del todo, solo escribe `mail.failed` en el log. Se llama **después** del `COMMIT`. Para usar SMTP real basta otra clase con `send()` y `setMailer()` al arrancar. |
| **¿Dónde y cómo se utiliza?** | `purchaseRequest.service.ts:170`, `saleOffer.service.ts:143`, `trade.service.ts:120`, `managerAlert.service.ts:40`, `jobs/reservationExpiry.job.ts:18`. |
| **¿Qué pasa si se borra?** | No compilan esos 5 archivos. Si se llamara antes del `COMMIT`, el cliente podría recibir un correo de una solicitud que luego se deshizo. |
| **¿Cómo se haría en otra tecnología?** | Con `nodemailer` en Node o `smtplib` en Python dentro de un hilo. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/mailer.ts (líneas 57–68)
/**
 * Sends an email in the background. Call it only AFTER the transaction commits:
 * a slow or failing email server must never undo or delay the customer's request.
 */
export function enqueueMail(message: MailMessage): void {
  const task = sendWithRetry(activeMailer, message)
    .catch((error: unknown) => {
      logEvent("mail.failed", { to: maskEmail(message.to), subject: message.subject, error: String(error) });
    })
    .finally(() => pending.delete(task));
  pending.add(task);
}
```

**Alternativa básica (Python):**

```python
import smtplib, threading
from email.message import EmailMessage

def enqueue_mail(to, subject, text):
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
| `PricingService.quoteCar(carId, paymentMethod, conn?)` | `services/pricing.service.ts:45` | Cotiza un auto `Available`; avisa a gerentes si no hay precio. |
| `PricingService.estimateOffer(car)` | `pricing.service.ts:70` | Estima el auto de un cliente con el promedio de autos iguales. |
| `PricingService.saveBreakdown(tradeId, breakdown, conn)` | `pricing.service.ts:92` | Guarda o reemplaza el desglose (`ON DUPLICATE KEY UPDATE`). |
| `PricingService.recalculateForTrade(tradeId, damage, tires)` | `pricing.service.ts:100` | Recalcula tras la inspección (Flujo 5); **ningún endpoint la usa aún**. |
| `PricingRepository.referenceBasePrice(brand, model, year)` | `repositories/pricing.repository.ts:61` | `AVG(base_price)` de autos de la misma marca, modelo y año. |
| `ManagerAlertService.notifyMissingPrice(car)` | `services/managerAlert.service.ts:27` | Correo y notificación a gerentes, máximo una vez cada 24 h por auto. |
| `PurchaseRequestService.freeSlots(carId)` | `services/purchaseRequest.service.ts:70` | Horarios libres de 30 min dentro de las 72 h. |
| `businessSlots(from, to)`, `isBusinessHour(date)` | `utils/schedule.ts:23`, `14` | Horarios cada 30 min en horario de atención. |
| `isWithin72Hours(conn, datetime)` | `repositories/trade.repository.ts:295` | Compara con `NOW()` de MySQL. |
| `isSlotTaken(conn, email, carId, datetime)` | `trade.repository.ts:310` | Lectura simple (sin `FOR UPDATE`, para evitar *deadlocks*). |
| `pickEmployee(conn)` | `trade.repository.ts:322` | Empleado con menos operaciones activas. |
| `insertTrade(conn, t)` | `trade.repository.ts:346` | `trade_date` y `reserved_until` salen del mismo `NOW()`, así el CHECK de 72 h siempre se cumple. |
| `TradeService.getForCustomer` / `getForStaff` / `cancelByCustomer` | `services/trade.service.ts:71`, `64`, `97` | Vista del cliente (sin datos de contacto), vista del personal y cancelación. |
| `savedBreakdown(details)` | `trade.service.ts:34` | Rearma el desglose guardado (solo totales) con la misma forma que la cotización. |
| `createManageToken()`, `hashManageToken(token)`, `manageLink(id, token)` | `utils/manageToken.ts:12`, `4`, `18` | Token aleatorio, su hash y el enlace del cliente. |
| `logEvent(event, fields)` | `utils/logger.ts:28` | Una línea JSON con fecha de Ciudad de México y solo ids y montos. |
| `isDuplicateEntry(error, key?)` | `utils/transaction.ts:23` | Reconoce el error `ER_DUP_ENTRY` de una UNIQUE. |
| `rejectUnknownFields(data, allowed)`, `parsePurchaseRequest(body)` | `validators/purchaseRequest.ts:22`, `57` | 400 ante campos inesperados; valida la compra. |
| `readCarOffer`, `readVin`, `readPlates` | `validators/carOffer.ts` | Datos del auto ofrecido (kilometraje desde 0), VIN y placas opcionales. |

### 8.6 Pruebas de manejo

#### `MySqlTestDriveRepository.schedule` (detección de traslapes)

> **En una frase:** agenda la prueba solo si el auto está libre en ese horario.

**Firmas:** `scheduleIfFree(input: ScheduleTestDriveDto): Promise<ScheduleResult>` — `repositories/testDrive.repository.ts:67`; `private schedule(conn, input): Promise<ScheduleResult>` — `testDrive.repository.ts:130`. `ScheduleResult` es `{ ok: true, testDrive }` o `{ ok: false, reason }`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una operación "revisar y luego insertar" hecha atómica con una transacción y un bloqueo. |
| **¿Qué hace en CarWeb?** | Impide dos pruebas traslapadas del mismo auto. |
| **¿Cómo funciona?** | 1. `SELECT car_id ... FOR UPDATE` serializa por auto. <br>2. Revisa empleado, cita, tipo y prueba previa. <br>3. Traslape: `schedule_start < finNuevo AND schedule_end > inicioNuevo`. <br>4. Si no hay, `INSERT`. <br>5. Devuelve un resultado tipado en vez de lanzar errores; el servicio decide el código HTTP. |
| **¿Dónde y cómo se utiliza?** | `TestDriveService.schedule` (`services/testDrive.service.ts:22`). |
| **¿Qué pasa si se borra?** | `POST /test-drives` no compila. Sin el `FOR UPDATE`, dos empleados podrían agendar el mismo auto a la vez. |
| **¿Cómo se haría en otra tecnología?** | Python + `sqlite3` con `BEGIN IMMEDIATE` y la misma condición. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/repositories/testDrive.repository.ts (líneas 157–171)
    // Two ranges overlap when each one starts before the other ends.
    // Touching ranges (one ends exactly when the other starts) are allowed.
    // Uses idx_test_drives_car_id_schedule_start.
    const [overlaps] = await conn.query<OverlapRow[]>(
      `SELECT test_drive_id,
              DATE_FORMAT(schedule_start, '%Y-%m-%d %H:%i:%s') AS schedule_start,
              DATE_FORMAT(schedule_end, '%Y-%m-%d %H:%i:%s') AS schedule_end
         FROM test_drives
        WHERE car_id = ?
          AND schedule_start < ?
          AND schedule_end > ?
        // ...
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
| `parseScheduleTestDrive(body): ScheduleTestDriveDto` | `validators/testDrive.ts:33` | Ids positivos, fechas reales, fin > inicio. |
| `listPendingAppointments()` | `testDrive.repository.ts:83` | Citas `Test drive` desde hoy sin prueba (`NOT EXISTS`). |
| `listUpcoming()` | `testDrive.repository.ts:105` | Pruebas con `schedule_end >= NOW()`. |
| `addMinutes(value, minutes)` | `pages/employee-test-drives/employee-test-drives.component.ts:90` | Suma minutos a un valor `datetime-local` (duración por defecto 45). |

### 8.7 Refacciones y movimientos

#### `MySqlSparePartRepository.createStockMovement`

> **En una frase:** registra una entrada o salida de una refacción y cambia su estado de almacén.

**Firma:** `createStockMovement(sparePartId: number, staffId: number, staffRole: "Employee" | "Manager", data: CreateStockMovementDto): Promise<StockMovementDto>` — `repositories/sparePart.repository.ts:118`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una transacción que escribe en la bitácora `stock_movements` y actualiza `spare_parts`. |
| **¿Qué hace en CarWeb?** | Implementa parte de US-22 para refacciones. **Contra la base real falla** (columnas `staff_id`/`staff_role` inexistentes). |
| **¿Cómo funciona?** | 1. `SELECT inventory_status ... FOR UPDATE`. <br>2. Una entrada exige `Out of stock`; una salida, `In stock`; si no, `MOVEMENT_CONFLICT` (409). <br>3. `INSERT` del movimiento. <br>4. `UPDATE` del estado. <br>5. `commit`. |
| **¿Dónde y cómo se utiliza?** | `SparePartService.createStockMovement` (`services/sparePart.service.ts:58`); ruta `POST /spare-parts/:id/stock-movements`; pantalla `spare-part-detail` (`recordMovement`). |
| **¿Qué pasa si se borra?** | No compila el servicio. Hoy el botón de la pantalla ya responde error 500 con datos reales. |
| **¿Cómo se haría en otra tecnología?** | Python con `with db:` y las columnas correctas `manager_id`, `manager_role`. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/repositories/sparePart.repository.ts (líneas 134–149)
      const expectedStatus = data.movementType === "In" ? "Out of stock" : "In stock";
      if (part.inventory_status !== expectedStatus) {
        throw new Error("MOVEMENT_CONFLICT");
      }
      const [result] = await connection.execute<ResultSetHeader>(
        `INSERT INTO stock_movements
          (car_id, spare_part_id, staff_id, staff_role, movement_type, reason)
         VALUES (NULL, ?, ?, ?, ?, ?)`,
        [sparePartId, staffId, staffRole, data.movementType, data.reason],
      );
      const newStatus = data.movementType === "In" ? "In stock" : "Out of stock";
      // ...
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
| `MySqlSparePartRepository.findAvailable(search, limit, offset)` | `sparePart.repository.ts:49` | Página + total, con búsqueda escapada (no filtra por estado). |
| `MySqlSparePartRepository.findById(id)` / `create(data)` | `sparePart.repository.ts:72`, `82` | Detalle; alta revisando que exista el auto. |
| `SparePartService.list`, `getById`, `create` | `services/sparePart.service.ts:36`, `52`, `24` | Paginación y traducción de errores. |
| `parseCreateSparePart(body)`, `parseCreateStockMovement(body)` | `validators/sparePart.ts:9`, `88` | Marca, modelo, precio, auto; tipo `In`/`Out` y motivo válido. |
| `SparePartController.createStockMovement` | `controllers/sparePart.controller.ts:48` | Toma `staffId` y rol del token, nunca del cuerpo. |

### 8.8 Tareas programadas

#### `startReservationExpiryJob` y `releaseExpiredReservations`

> **En una frase:** cada 5 minutos, cancela las reservas de compra de más de 72 horas, libera el auto y cancela su cita.

**Firmas:** `startReservationExpiryJob(repository: TradeRepository, intervalMs = 300000, logger = console): () => void` — `jobs/reservationExpiry.job.ts:47` (devuelve una función para detenerla); `releaseExpiredReservations(repository): Promise<ReleasedReservation[]>` — `reservationExpiry.job.ts:13`; `MySqlTradeRepository.releaseExpiredReservations()` — `repositories/trade.repository.ts:462`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una tarea programada dentro del proceso de Node.js, hecha con `setInterval` (no hay `node-cron` ni evento de MySQL). |
| **¿Qué hace en CarWeb?** | Hace cumplir la regla de 72 horas de la solicitud de compra (US-09). |
| **¿Cómo funciona?** | 1. Corre una vez al arrancar y luego cada 5 min; no arranca con `NODE_ENV=test` (`app.ts:20-22`). <br>2. La bandera `running` evita dos ejecuciones encimadas. <br>3. Busca compras activas `In progress` con `reserved_until < NOW()` cuya cita no esté `Completed`. <br>4. Cada una se libera en **su propia** transacción: vuelve a leerla con `FOR UPDATE`, la marca `Cancelled`, libera el auto y cancela la cita con el motivo "Reservation expired (72 h)". <br>5. Después de cada `COMMIT`, correos y log. <br>6. `timer.unref()` hace que la tarea no impida cerrar el proceso. |
| **¿Dónde y cómo se utiliza?** | Se arranca en `src/app.ts:21`. Pruebas: `tests/reservationExpiry.job.test.ts` (5) y T4.16–T4.18 de `tests/flow4.integration.test.ts`. |
| **¿Qué pasa si se borra?** | Nada truena, pero los autos apartados quedarían `Reserved` para siempre y nunca regresarían al catálogo (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | Con `setInterval`, un cron del sistema operativo o `APScheduler` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/repositories/trade.repository.ts (líneas 476–505)
    for (const candidate of candidates) {
      const conn = await this.db.getConnection();
      try {
        await conn.beginTransaction();
        // Locks the row and checks again: another run (or the customer) may have changed it meanwhile.
        // ...
        await conn.execute("UPDATE trades SET status = 'Cancelled', is_active = FALSE WHERE trade_id = ?", [tradeId]);
        if (carId !== null) await this.releaseCar(conn, carId);
        if (sparePartId !== null) {
          await conn.execute("UPDATE spare_parts SET status = 'Available' WHERE part_id = ? AND status = 'Reserved'", [sparePartId]);
        }
        await this.cancelAppointment(conn, Number(row["appointment_id"]), "Reservation expired (72 h)");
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

#### `AuthService`

> **En una frase:** guarda quién inició sesión y su token, y avisa a toda la app.

**Firmas:** `login(credentials: LoginRequest): Observable<LoginResponse>` — `services/auth.service.ts:52`; `logout(): void` — `62`; *signals* `user`, `token`, `isEmployee`, `isManager` — `41-50`; funciones `isEmployeeRole(role)` y `isManagerRole(role)` — `104`, `108`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Un servicio *singleton* de Angular que maneja la sesión del personal. |
| **¿Qué hace en CarWeb?** | Lo usan el login, los *guards*, los encabezados (nombre y "Log out") y los servicios que mandan el token. |
| **¿Cómo funciona?** | Al crearse, restaura usuario y token de `sessionStorage` (solo en el navegador; en el servidor SSR no existe). `login` guarda la sesión con `tap`. `logout` limpia *signals* y almacenamiento. `sessionStorage` se borra al cerrar la pestaña. |
| **¿Dónde y cómo se utiliza?** | `guards/*.ts`, `pages/login/`, `components/portal-header/`, `components/site-header/`, servicios con token. |
| **¿Qué pasa si se borra?** | No compilan *guards*, login ni servicios. |
| **¿Cómo se haría en otra tecnología?** | Un módulo JavaScript con funciones `saveSession` y `clearSession` sobre `sessionStorage`. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/services/auth.service.ts (líneas 62–80)
  logout(): void {
    this.currentUser.set(null);
    this.currentToken.set(null);
    if (!this.isBrowser) return;
    sessionStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  }
  private setSession(user: LoggedUser, token: string): void {
    this.currentUser.set(user);
    this.currentToken.set(token);
    if (!this.isBrowser) return;
    // ...
```

**Alternativa básica (JavaScript):**

```js
export function saveSession(user, token) {
  sessionStorage.setItem('carweb.user', JSON.stringify(user));
  sessionStorage.setItem('carweb.token', token);
}
export function clearSession() {
  sessionStorage.removeItem('carweb.user');
  sessionStorage.removeItem('carweb.token');
}
export const currentUser = () => JSON.parse(sessionStorage.getItem('carweb.user') ?? 'null');
```

#### `CarDetailComponent.submitAppointment`

> **En una frase:** envía la cita del modal y muestra al cliente su enlace para administrarla.

**Firma:** `protected submitAppointment(data: CreateAppointment): void` — `pages/car-detail/car-detail.component.ts:82`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | El manejador del evento `submitted` de `AppointmentModalComponent`. |
| **¿Qué hace en CarWeb?** | Une la cita con el auto que se está viendo y, al tener éxito, crea el enlace `/appointments/:id/manage?token=...` con `manageLink`. Como no hay correo, **este enlace en pantalla es la única forma** de que el cliente guarde su token. |
| **¿Cómo funciona?** | Ignora clics repetidos con `appointmentSubmitting`. Llama al servicio; `finalize` apaga el indicador; en error, `apiErrorText` arma el mensaje. |
| **¿Dónde y cómo se utiliza?** | Plantilla `car-detail.component.html` (modal y enlace en líneas 47-56). |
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
      // ...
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

**Firmas:** `bookEvaluation(event)` — `pages/sell-my-car/sell-my-car.component.ts:130`; `getEstimate(event)` — `165`; `pickPhotos(input: HTMLInputElement): Promise<void>` — `181`; `submitOffer()` — `197`; `checkPhotos(files): string | null` — `33`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | La página más compleja del lado del cliente. |
| **¿Qué hace en CarWeb?** | Implementa US-11 en el navegador. Guarda `appointment` y `token` en la URL para no perderlos al recargar. |
| **¿Cómo funciona?** | Si el formulario del auto cambia, borra la estimación y la aceptación (`120-126`), porque la estimación solo vale para esos datos. `canSubmit` exige estimación, VIN válido, ≥ 3 fotos y aceptación (`111-113`). |
| **¿Dónde y cómo se utiliza?** | Ruta `/sell-my-car`; también se abre con `?appointment=&token=` desde un enlace. |
| **¿Qué pasa si se borra?** | `ng build` falla en `app.routes.ts`; el cliente no puede ofrecer su auto. |
| **¿Cómo se haría en otra tecnología?** | Tres formularios HTML que se muestran uno tras otro. |

**En el código de CarWeb:**

```ts
// CarWebCode/frontend/src/app/pages/sell-my-car/sell-my-car.component.ts (líneas 33–40 y 122–128)
export function checkPhotos(files: { type: string; size: number }[]): string | null {
  if (files.length < MIN_PHOTOS || files.length > MAX_PHOTOS) {
    return `Choose between ${MIN_PHOTOS} and ${MAX_PHOTOS} photos.`;
  }
  if (files.some((f) => !PHOTO_TYPES.includes(f.type))) return 'Photos must be JPG or PNG.';
  if (files.some((f) => f.size > MAX_PHOTO_BYTES)) return 'Each photo must be 5 MB or less.';
  return null;
}
// ...
    this.carForm.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.estimate.set(null);
      // ...
```

**Alternativa básica (JavaScript):**

```js
function checkPhotos(files) {
  if (files.length < 3 || files.length > 5) return 'Choose between 3 and 5 photos.';
  if ([...files].some((f) => !['image/jpeg', 'image/png'].includes(f.type))) return 'Photos must be JPG or PNG.';
  if ([...files].some((f) => f.size > 5 * 1024 * 1024)) return 'Each photo must be 5 MB or less.';
  return null;
}
carForm.addEventListener('input', () => { estimate = null; acceptBox.checked = false; });
```

#### `EmployeeAppointmentsComponent`

> **En una frase:** la bandeja donde el personal decide las citas.

**Firmas:** `confirm(appointment)` — `pages/employee-appointments/employee-appointments.component.ts:83`; `open(kind, appointment)` — `91`; `submitAction(event)` — `102`; `private run(appointment, request, success)` — `135`; *signals* `visible` y `counts` — `43`, `59`.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | La página `/employee/appointments` (US-13). |
| **¿Qué hace en CarWeb?** | Muestra pestañas `Pending`, `Confirmed` y `All` con contadores, búsqueda local y acciones confirmar, rechazar, cancelar y reprogramar. |
| **¿Cómo funciona?** | `rxResource` carga todas las citas una vez; `visible` filtra y ordena en el navegador. Rechazar y cancelar piden motivo antes de enviar; reprogramar revisa horario de atención. `busyId` evita dos acciones a la vez; tras cada éxito, `list.reload()`. |
| **¿Dónde y cómo se utiliza?** | Ruta con `employeeGuard`; enlazada desde los portales del empleado y del gerente. |
| **¿Qué pasa si se borra?** | El personal no puede confirmar citas desde la interfaz (solo con Postman). |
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
    return filter === 'All'
      // ...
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
| `ManageAppointmentComponent` | `pages/manage-appointment/manage-appointment.component.ts:37` | Página del cliente: ver, mover, cancelar, cambiar precio pedido y ver o cancelar su solicitud (con un paso de confirmación); `send` centraliza las peticiones. |
| `BuyCarComponent` | `pages/buy-car/buy-car.component.ts:39` | Solicitud de compra: pide el desglose al cambiar la forma de pago, muestra horarios de las próximas 72 h y nunca envía precio; un 409 muestra "This car was just reserved by someone else." |
| `phoneValidator(control)` | `pages/buy-car/buy-car.component.ts:23` | De 10 a 15 dígitos, igual que la API. |
| `PriceBreakdownComponent` | `components/price-breakdown/price-breakdown.component.ts:14` | Tabla del desglose con signos y la etiqueta "Estimated – subject to inspection"; solo muestra lo que calculó la API. |
| `PricingService.quote`, `PurchaseRequestService.slots` / `create`, `TradeRequestService.get` / `cancel` | `services/pricing.service.ts:13`, `purchase-request.service.ts:14` y `21`, `trade-request.service.ts:16` y `23` | Llamadas del Flujo 4; el token del cliente va en la cabecera `X-Manage-Token` o en el cuerpo. |
| `ManagerInventoryComponent.saveCar` / `savePrice` / `remove` | `pages/manager-inventory/manager-inventory.component.ts:155`, `196`, `208` | Alta y edición, precio y baja lógica. |
| `StaffManagementComponent` | `pages/staff-management/staff-management.component.ts:14` | CRUD de personal con `window.confirm` antes de borrar. |
| `EmployeeProfileComponent` | `pages/employee-profile/employee-profile.component.ts:15` | Edita el perfil propio. |
| `ManagerTableComponent` | `pages/manager-table/manager-table.component.ts:15` | Tabla genérica; `switchMap` cambia de tabla al cambiar la URL. |
| `SparePartDetailComponent.recordMovement` | `pages/spare-part-detail/spare-part-detail.component.ts:70` | Registra entrada o salida (propone la contraria al estado actual). |
| `SparePartsComponent.registerSparePart` | `pages/spare-parts/spare-parts.component.ts:50` | Alta de refacción. |
| `EmployeeTestDrivesComponent.submit` | `pages/employee-test-drives/employee-test-drives.component.ts:60` | Agenda la prueba con el usuario en sesión como acompañante. |
| `AppointmentModalComponent.submitAppointment` | `components/appointment-modal/appointment-modal.component.ts:116` | Valida fecha futura, ≤ 30 días y horario; emite `submitted`. |
| `SiteHeaderComponent.onSearch(term)` | `components/site-header/site-header.component.ts:21` | Busca en autos o refacciones según la página actual. |
| `SearchBarComponent.submit(event)` | `components/search-bar/search-bar.component.ts:16` | Emite el término sin espacios; ignora búsquedas vacías. |
| `PortalHeaderComponent.logout()` | `components/portal-header/portal-header.component.ts:23` | Cierra sesión y va a `/login`. |
| `QuickAccessSidebarComponent` | `components/quick-access-sidebar/quick-access-sidebar.component.ts:25` | Menú lateral accesible (cierra con Escape y regresa el foco). |
| `CarCardComponent`, `ButtonComponent`, `CardComponent`, `SiteFooterComponent` | `components/` | Componentes de presentación. |
| `ImgFallbackDirective` | `directives/img-fallback.directive.ts:10` | Cambia una foto rota por `car-placeholder.svg` sin ciclo infinito. |
| `apiErrorText(error, fallback)` | `utils/http-error.ts:7` | Lee `{ message }` o `{ error }` del backend; mensajes para 0 y 413. |
| `pillClass(status)` | `utils/http-error.ts:23` | `"In progress"` → `ws-pill ws-pill--in-progress`. |
| `sqlToDate`, `sqlToInput`, `inputToSql`, `dateToInput`, `daysFromNow`, `isBusinessHours` | `utils/datetime.ts:6-40` | Conversión de fechas locales y horario de atención. |
| `manageLink(id, token)` | `services/appointment.service.ts:87` | Arma la ruta y el *query* del enlace del cliente. |

---

## 9. Seguridad

CarWeb protege los datos (hash de contraseñas y tokens, SQL parametrizado, revisión de archivos), la red (límite de peticiones, cabeceras `helmet`, CORS limitado) y las cuentas (bloqueo tras 3 intentos). La deuda principal es que el JWT vive en `sessionStorage` y no en una cookie `httpOnly`. Esta tabla resume todo; después hay una ficha por cada control **que existe**.

| Control | ¿Existe? | Dónde | Ataque que evita |
| --- | --- | --- | --- |
| Contraseñas con hash | **Sí** (bcrypt, costo 10) | `controllers/userController.ts:97`, `317` | Robo de contraseñas si se filtra la base |
| JWT | **Sí, en cabecera `Authorization` y `sessionStorage`**, no en cookie `httpOnly` | `userController.ts:351`, `middlewares/auth.middleware.ts:15` | Suplantación de identidad |
| Bloqueo tras intentos fallidos | **Sí**: 3 fallos seguidos → 15 min (423) | `userController.ts:297-341`, columnas `staff.failed_attempts` y `locked_until` | Fuerza bruta contra una cuenta |
| Límite de peticiones | **Sí**: login (10 fallos / 15 min por IP) y escrituras públicas (10 POST / 15 min) | `middlewares/rateLimit.ts:9` y `28` | Fuerza bruta y abuso (apartar todo el catálogo) |
| Autorización por rol | **Sí** | `auth.middleware.ts:67-95`, `routes/*.ts` | Escalada de privilegios |
| Validación de entradas | **Sí**, con funciones propias (no zod) y rechazo de campos inesperados | `validators/`, `validators/purchaseRequest.ts:22` | Datos inválidos, precios inventados |
| Consultas parametrizadas | **Sí**, en todo el backend | `repositories/`, controladores | Inyección SQL |
| Lista blanca de tablas | **Sí** | `controllers/managerData.controller.ts:4-45` | Inyección SQL por nombre de tabla |
| Límite de tamaño del cuerpo | **Sí** (100 KB; 70 MB solo en ofertas) | `server.ts:27-28` | Agotar memoria con cuerpos gigantes |
| Revisión de archivos subidos | **Sí** (bytes reales, tamaño, nombre aleatorio) | `utils/photo.util.ts:18-52` | Subir archivos maliciosos |
| Tokens de enlace guardados como hash | **Sí** (SHA-256) | `utils/manageToken.ts:4-15` | Uso de enlaces robados de la base |
| Respuesta igual para id o token incorrecto | **Sí** | `Appointments.controller.ts:136-141`, `trade.service.ts:73` | Enumeración de citas |
| Bloqueos de fila y `UPDATE` condicional | **Sí** | repositorios, `trade.repository.ts:281` | Condiciones de carrera (doble reserva) |
| Cabeceras de seguridad (`helmet`) | **Sí** | `server.ts:23` | *Clickjacking*, *sniffing* de tipos, quita `X-Powered-By` |
| CORS | **Sí, limitado a `FRONTEND_ORIGIN`** | `server.ts:24` | Que otra página lea las respuestas de la API |
| Manejo de errores sin filtrar datos | **Sí** | `middlewares/errorHandler.ts:19-31` | Fuga de información interna |
| Log sin datos personales | **Sí** (solo ids y montos; correos enmascarados) | `utils/logger.ts:23-30`, `services/mailer.ts:14-17` | Fuga de datos por los registros |
| Rutas protegidas en el frontend | **Sí** (solo experiencia de usuario) | `guards/` | Navegación accidental |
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
| **¿Dónde y cómo se utiliza?** | `userController.ts:97` (alta), `139` (edición), `223` (perfil), `317` (login). |
| **¿Qué pasa si se borra?** | Quien obtenga una copia de la base vería todas las contraseñas (y muchas personas las repiten en otros sitios). |
| **¿Cómo se haría en otra tecnología?** | `argon2-cffi` o `bcrypt` en Python (nunca MD5 ni SHA-1). |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/controllers/userController.ts (líneas 96–102)
  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO staff (name, phone, email, password_hash, role)
       VALUES (?, ?, ?, ?, ?)`,
      [name.trim(), phone.trim(), email.trim(), passwordHash, role.toLowerCase()]
    );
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
| **¿Qué hace en CarWeb?** | El token viaja como `Authorization: Bearer …` y se guarda en `sessionStorage`. **No es una cookie `httpOnly`**: un *script* malicioso en la página (XSS) podría leerlo. A cambio, no es vulnerable a CSRF. |
| **¿Cómo funciona?** | Ver fichas de [JWT](#jwt-json-web-token) y [`authenticateToken`](#authenticatetoken). La clave `JWT_SECRET` debe estar en `.env`; sin ella el login responde 500. |
| **¿Dónde y cómo se utiliza?** | Firma `userController.ts:351-360`; verificación `auth.middleware.ts:39-58`; almacenamiento `frontend/src/app/services/auth.service.ts:72-80`. |
| **¿Qué pasa si se borra?** | Sin token, el personal no puede usar ninguna ruta protegida (401). Si `JWT_SECRET` fuera débil o se publicara, cualquiera podría fabricar tokens de gerente. |
| **¿Cómo se haría en otra tecnología?** | Sesión en servidor con cookie `httpOnly` (`express-session`); ejemplo en la ficha de JWT. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/middlewares/auth.middleware.ts (líneas 20–37)
  const authorization = req.headers.authorization;
  if (!authorization || !authorization.startsWith("Bearer ")) {
    res.status(401).json({
      error: "Authentication required"
    // ...
  }
  const token = authorization.split(" ")[1];
  const secret = process.env["JWT_SECRET"];
  if (!token || !secret) {
    res.status(401).json({
      error: "Invalid authentication"
  // ...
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
| **¿Dónde y cómo se utiliza?** | `controllers/userController.ts:11-13` (constantes), `297-341` (login), `137` (desbloqueo al cambiar contraseña); columnas en `sql/schema.sql:36-38` y migración `sql/migrations/005_login_lockout.sql`. Pruebas en `tests/login.test.ts`. |
| **¿Qué pasa si se borra?** | El login funciona igual, pero un atacante puede probar contraseñas sin límite por cuenta (fallo silencioso). Si se borran las columnas sin quitar el código, el login responde 500 (`Unknown column`). |
| **¿Cómo se haría en otra tecnología?** | Las mismas dos columnas y el mismo `UPDATE` desde Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/controllers/userController.ts (líneas 318–328)
      if (user) {
        // MySQL evaluates SET from left to right, so both expressions read the old
        // failed_attempts. The 3rd failure locks the account and restarts the count.
        await pool.execute(
          `UPDATE staff
           SET locked_until = IF(failed_attempts + 1 >= ?, NOW() + INTERVAL ? MINUTE, NULL),
               failed_attempts = IF(failed_attempts + 1 >= ?, 0, failed_attempts + 1)
           WHERE staff_id = ?`,
          [MAX_FAILED_LOGINS, LOCKOUT_MINUTES, MAX_FAILED_LOGINS, user.staff_id]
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
| **¿Qué hace en CarWeb?** | Dos limitadores: `createLoginLimiter` (10 inicios de sesión **fallidos** cada 15 min; los aciertos no cuentan) y `createPublicWriteLimiter` (10 POST cada 15 min en compras y ofertas, para que un *script* no aparte todo el catálogo). |
| **¿Cómo funciona?** | Ver ficha de [`express-rate-limit`](#express-rate-limit). Se apagan mientras corren las pruebas (`NODE_ENV=test`); sus propias pruebas los encienden con `skip: () => false`. |
| **¿Dónde y cómo se utiliza?** | `middlewares/rateLimit.ts:9-39`; `routes/userRoutes.ts:16`, `routes/purchaseRequest.routes.ts:12`, `routes/SaleOffers.routes.ts:8`. |
| **¿Qué pasa si se borra?** | Todo sigue funcionando, pero se puede probar contraseñas o crear solicitudes sin límite desde una IP (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | `Flask-Limiter` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/middlewares/rateLimit.ts (líneas 28–39)
export function createLoginLimiter(options: Partial<Options> = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { ok: false, message: "Too many failed login attempts from this device. Try again in 15 minutes." },
    skip: () => process.env["NODE_ENV"] === "test",
    ...options,
  });
}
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
| **¿Dónde y cómo se utiliza?** | `server.ts:3` y `23`; probado en `tests/server.test.ts`. |
| **¿Qué pasa si se borra?** | La app funciona igual, pero sin esas cabeceras (fallo silencioso). |
| **¿Cómo se haría en otra tecnología?** | `flask-talisman` en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/server.ts (líneas 21–24)
        // Configured here (not in start) so tests can use `server` without listening on a port.
        // Security headers (nosniff, frame protection, HSTS...) on every response, errors included.
        this.server.use(helmet());
        this.server.use(cors({ origin: process.env["FRONTEND_ORIGIN"] || DEFAULT_FRONTEND_ORIGIN }));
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
| **¿Qué hace en CarWeb?** | Tres niveles: público, personal (`requireStaff`) y gerente (`requireManager`). El `staffId` para auditoría (`decision_by`, movimientos, quién acompaña la prueba de manejo) también se toma de `req.auth`, nunca del cuerpo. |
| **¿Cómo funciona?** | Ver ficha de [`requireManager` y `requireStaff`](#requiremanager-y-requirestaff). |
| **¿Dónde y cómo se utiliza?** | `routes/Cars.routes.ts:9`, `userRoutes.ts`, `appointment.routes.ts`, `sparePart.routes.ts`, `managerData.routes.ts`, `testDrive.routes.ts:8`, `trade.routes.ts:11`; `controllers/testDrive.controller.ts:12`. |
| **¿Qué pasa si se borra?** | Un empleado podría hacer tareas de gerente sin que nada falle visiblemente. |
| **¿Cómo se haría en otra tecnología?** | Decorador `require_role("manager")` en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/routes/testDrive.routes.ts (líneas 5–13)
// Employee routes (Manage test drive appointments): only logged-in employees and managers.
export function createTestDriveRouter(controller: TestDriveController): Router {
  const router = Router();
  router.use(authenticateToken, requireStaff);
  router.get("/", controller.listUpcoming);
  router.get("/pending-appointments", controller.listPendingAppointments);
  router.post("/", controller.schedule);
  return router;
}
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
| **¿Qué es?** | Revisar tipo, formato, longitud y rango de cada dato antes de usarlo. |
| **¿Qué hace en CarWeb?** | Funciones propias en `validators/`; los límites coinciden con las columnas. En compras y ofertas, además, **un campo inesperado** (como `price`) responde 400, para que nadie pueda imponer un precio. |
| **¿Cómo funciona?** | Ver ficha de la [capa de validadores](#capa-de-validadores-y-dto-los-modelos). Las fechas se reconstruyen y comparan para rechazar fechas imposibles como el 31 de febrero (`validators/appointment.ts:47-62`). |
| **¿Dónde y cómo se utiliza?** | `validators/*.ts`; `rejectUnknownFields` en `validators/purchaseRequest.ts:22` y `controllers/SaleOffers.controller.ts:21`. |
| **¿Qué pasa si se borra?** | Algunos datos los frena MySQL (CHECK, ENUM) con un 500 poco claro; otros entran, como citas fuera de horario o precios inventados. |
| **¿Cómo se haría en otra tecnología?** | `pydantic` en Python, con `extra="forbid"` para rechazar campos de más. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/validators/purchaseRequest.ts (líneas 17–27)
/**
 * Rejects any field that is not expected. The price is always calculated by the server,
 * so a request that sends `price`, `finalPrice` or anything else gets a 400 instead of
 * being silently accepted.
 */
export function rejectUnknownFields(data: Record<string, unknown>, allowed: readonly string[]): void {
  const unknown = Object.keys(data).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw new BadRequestError(`These fields are not allowed: ${unknown.join(", ")}`);
  }
}
```

**Alternativa básica (pydantic):**

```python
from pydantic import BaseModel, ConfigDict, Field

class PurchaseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")   # un campo "price" lanza error
    carId: int = Field(gt=0)
    paymentMethod: str = Field(pattern="^(Cash|Bank transfer|Financing)$")
    clientName: str = Field(min_length=2, max_length=100)
    clientEmail: str = Field(max_length=255)
    appointmentDatetime: str
```

#### Consultas parametrizadas

> **En una frase:** los valores del usuario nunca se pegan dentro del texto SQL.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Enviar el SQL con marcadores `?` y los valores por separado; el driver los escapa. |
| **¿Qué hace en CarWeb?** | Todas las consultas con datos del usuario usan `?`. Donde el SQL se arma con texto (filtros, columnas del gerente), el texto viene de constantes, no del usuario. |
| **¿Cómo funciona?** | `pool.execute(sql, params)` usa sentencias preparadas de MySQL; `query(sql, params)` escapa en el cliente. En ambos casos `' OR 1=1 --` se trata como texto. |
| **¿Dónde y cómo se utiliza?** | Todo `repositories/`, `controllers/userController.ts`, `Cars.Controller.ts`, `Appointments.controller.ts`, `SaleOffers.controller.ts`. |
| **¿Qué pasa si se borra?** | Si se concatenara el correo en el login, un atacante podría entrar sin contraseña o leer toda la base (inyección SQL). |
| **¿Cómo se haría en otra tecnología?** | `cursor.execute("... WHERE email = ?", (email,))` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/controllers/Cars.Controller.ts (líneas 253–261)
            const conditions = ["status = 'Available'", "inventory_status = 'In stock'", "sale_price is not null"];
            const params: string[] = [];
            if (brand) { conditions.push("brand = ?"); params.push(brand); }
            if (model) { conditions.push("model = ?"); params.push(model); }

            const [cars] = await pool.execute<RowDataPacket[]>(
                `select car_id, brand, model, year, version, mileage, color, sale_price, photos from cars where ${conditions.join(" and ")}`,
                params,
            );
```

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
| **¿Dónde y cómo se utiliza?** | `utils/photo.util.ts:18-52`, `services/saleOffer.service.ts:182-190`, `server.ts:27`. En el navegador, además, `checkPhotos` (`sell-my-car.component.ts:33`). |
| **¿Qué pasa si se borra?** | Se podrían guardar archivos peligrosos en el servidor; con un nombre elegido por el usuario, incluso escribir fuera de la carpeta. |
| **¿Cómo se haría en otra tecnología?** | En Flask, leyendo los primeros bytes y usando un `uuid4()` como nombre. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/services/saleOffer.service.ts (líneas 182–190)
  private checkPhotos(photos: unknown[]): Photo[] {
    if (!Array.isArray(photos) || photos.length < MIN_PHOTOS || photos.length > MAX_PHOTOS) {
      throw new BadRequestError(`Send between ${MIN_PHOTOS} and ${MAX_PHOTOS} photos.`);
    }
    const checked = photos.map(checkPhoto);
    if (checked.includes("too-large")) throw new PayloadTooLargeError("Every photo must be 5 MB or less.");
    if (checked.includes("invalid")) throw new BadRequestError("Every photo must be a real JPG or PNG image.");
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
| **¿Cómo funciona?** | 32 bytes aleatorios (256 bits) hacen imposible adivinarlo, por eso basta SHA-256 sin sal (bcrypt solo hace falta para contraseñas cortas elegidas por personas). En consultas GET el token va en la cabecera `X-Manage-Token`, para que no quede en los registros del servidor. |
| **¿Dónde y cómo se utiliza?** | `utils/manageToken.ts:4-15`; comparación con `SHA2(?, 256)` en `Appointments.controller.ts:37`, `131`, `262` y `SaleOffers.controller.ts:94`; con `hashManageToken` en `saleOffer.service.ts:88` y `trade.service.ts:72`. Columna `manage_token_hash CHAR(64)` con `UNIQUE`. |
| **¿Qué pasa si se borra?** | Si se guardara el token en claro, quien lea la base (por ejemplo, desde un respaldo) podría cancelar las citas y solicitudes de todos los clientes. |
| **¿Cómo se haría en otra tecnología?** | `secrets` + `hashlib` en Python (ver ficha de `node:crypto`). |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/utils/manageToken.ts (líneas 3–15)
/** SHA-256 (hex) of a "manage your appointment" token: the only form the database keeps. */
export function hashManageToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
/**
 * Token of the link the customer receives to manage their appointment (and the request
 * created with it). The token goes to the customer once; the database stores only its hash.
 */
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
| **¿Qué hace en CarWeb?** | Responde `Access-Control-Allow-Origin` con el origen de `FRONTEND_ORIGIN` (por defecto `http://localhost:4200`). Antes aceptaba cualquier origen (`*`). |
| **¿Cómo funciona?** | Ver ficha de [`cors`](#cors). CORS lo hace cumplir el **navegador**: no bloquea a Postman ni a un *script* del servidor, por eso no sustituye a la autenticación. |
| **¿Dónde y cómo se utiliza?** | `server.ts:7` y `24`; probado en `tests/server.test.ts`. |
| **¿Qué pasa si se borra?** | Con el proxy de desarrollo no cambia nada; sin `cors()`, un frontend en otro dominio no podría leer la API. Si se vuelve a `cors()` sin opciones, cualquier página podría leer las respuestas públicas. |
| **¿Cómo se haría en otra tecnología?** | `CORS(app, origins=["https://carweb.example"])` en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/server.ts (líneas 6–7 y 24)
/** Origin of the Angular app. Only this origin may read the API's responses from a browser. */
export const DEFAULT_FRONTEND_ORIGIN = "http://localhost:4200";
// ...
        this.server.use(cors({ origin: process.env["FRONTEND_ORIGIN"] || DEFAULT_FRONTEND_ORIGIN }));
```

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
| **¿Qué hace en CarWeb?** | Los errores inesperados responden `{ error: "Internal server error" }`. Los esperados (400, 404, 409, 413, 422, 503) dan un mensaje pensado para el usuario. Los errores de Express marcados como seguros (JSON mal formado, cuerpo demasiado grande) se traducen a un mensaje fijo. |
| **¿Cómo funciona?** | Ver ficha de [`errorHandler`](#errorhandler-y-notfoundhandler). Los controladores con SQL propio hacen lo mismo en su `catch` (`console.error` + 500). |
| **¿Dónde y cómo se utiliza?** | `middlewares/errorHandler.ts:9-31`; `catch` de `Cars.Controller.ts`, `Appointments.controller.ts`, `SaleOffers.controller.ts`, `userController.ts`. |
| **¿Qué pasa si se borra?** | Express mostraría el *stack trace* con rutas de archivos y, a veces, el SQL fallido. |
| **¿Cómo se haría en otra tecnología?** | `@app.errorhandler(Exception)` en Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/src/middlewares/errorHandler.ts (líneas 8–16)
/** Errors that Express' own middleware (for example the JSON parser) marks as safe to show. */
function clientError(err: unknown): { status: number; message: string } | null {
  if (typeof err !== "object" || err === null) return null;
  const { status, expose, type } = err as { status?: unknown; expose?: unknown; type?: unknown };
  if (typeof status !== "number" || status < 400 || status >= 500 || expose !== true) return null;
  if (type === "entity.too.large") return { status, message: "The request is too large" };
  if (type === "entity.parse.failed") return { status, message: "The request body is not valid JSON" };
  return { status, message: "The request could not be processed" };
}
```

**Alternativa básica (Flask):**

```python
@app.errorhandler(Exception)
def unexpected(error):
    app.logger.exception(error)          # detalle solo en el servidor
    return {"error": "Internal server error"}, 500
```

> **Para la presentación:** si preguntan por seguridad, empieza por lo fuerte: bcrypt, bloqueo tras 3 intentos, límite por IP, tokens con hash, SQL parametrizado, revisión de bytes de las fotos, `helmet` y CORS limitado. Después reconoce lo pendiente: el JWT en `sessionStorage` (riesgo de XSS), la falta de expiración por inactividad y de bitácora de inicios de sesión.

---

## 10. Pruebas

CarWeb tiene **298 pruebas automáticas** que pasan: 192 en el backend y 106 en el frontend. Además de las unitarias y de integración con la base simulada, el Flujo 4 tiene **35 pruebas de integración contra MySQL real**. No hay pruebas E2E (de punta a punta en un navegador).

| Tipo | Herramienta | Dónde | Cómo se corre |
| --- | --- | --- | --- |
| Unitarias del backend (funciones puras) | Vitest | `tests/pricing.engine.test.ts`, `carFilters.test.ts`, `carOffer.test.ts`, `appointmentService.test.ts`, `reservationExpiry.job.test.ts`, `pricing.service.test.ts` | `cd CarWebCode/backend && npm test` |
| Integración HTTP del backend (ruta → middleware → controlador → servicio, con base simulada) | Vitest + Supertest | `tests/cars.test.ts`, `inventory.test.ts`, `Appointments.test.ts`, `saleOffers.test.ts`, `testDrives.test.ts`, `spareParts.test.ts`, `managerData.test.ts`, `login.test.ts`, `server.test.ts` | igual |
| Integración contra **MySQL real** | Vitest + Supertest + base `carweb_test` | `tests/flow4.integration.test.ts`, `tests/support/testDatabase.ts` | igual; si MySQL no responde, estas pruebas se saltan |
| Unitarias del frontend (componentes, servicios, *guards*) | Vitest + `TestBed` + jsdom | `src/app/**/*.spec.ts` | `cd CarWebCode/frontend && npm test` |
| E2E | — | No existen | — |

En Windows, corre las pruebas del backend desde **PowerShell o CMD** con la ruta `D:\...`. Desde Git Bash (`/d/...`) Vitest carga dos copias de sí mismo y **todas** las suites fallan. La base `carweb_test` se crea sola desde `schema.sql` y se recarga desde `seed.sql` antes de cada prueba; `testDatabase.ts` se niega a borrar cualquier otra base (`assertTestDatabase`).

### Archivos de prueba del backend

| Archivo | Módulo que prueba | Pruebas |
| --- | --- | --- |
| `tests/app.test.ts` | Arranque (`app.ts`), sin la tarea de 72 h durante pruebas | 2 |
| `tests/server.test.ts` | 404 JSON, cabeceras de `helmet` y CORS | 4 |
| `tests/login.test.ts` | Login, bloqueo por cuenta y límite por IP | 7 |
| `tests/cars.test.ts` | Catálogo y detalle | 17 |
| `tests/carFilters.test.ts` | `buildCatalogCondition`, `escapeLike` | 5 |
| `tests/filterCars.test.ts` | `CarsController.filterCars` | 4 |
| `tests/inventory.test.ts` | Inventario del gerente | 15 |
| `tests/managerData.test.ts` | Tablas del gerente | 6 |
| `tests/appointmentService.test.ts` | Token y hash de la cita | 3 |
| `tests/Appointments.test.ts` | Cita del cliente (ver, mover, cancelar) | 18 |
| `tests/pricing.engine.test.ts` | Motor de precios | 11 |
| `tests/pricing.service.test.ts` | Cotización, estimación y alertas | 13 |
| `tests/saleOffers.test.ts` | Ofertas de venta (estimación y precio pedido) | 8 |
| `tests/carOffer.test.ts` | `readCarOffer`, `readVin`, `readPhoto` | 9 |
| `tests/flow4.integration.test.ts` | Flujo 4 completo contra MySQL real | 35 |
| `tests/testDrives.test.ts` | Pruebas de manejo (con token) | 25 |
| `tests/spareParts.test.ts` | Refacciones y movimientos | 5 |
| `tests/reservationExpiry.job.test.ts` | Tarea de 72 h | 5 |
| **Total (18 archivos)** | | **192** |

### Archivos de prueba del frontend

| Archivo (`CarWebCode/frontend/src/app/`) | Pruebas | Archivo | Pruebas |
| --- | --- | --- | --- |
| `app.component.spec.ts` | 1 | `pages/login/login.component.spec.ts` | 6 |
| `services/auth.service.spec.ts` | 7 | `pages/manage-appointment/…spec.ts` | 8 |
| `services/car.service.spec.ts` | 4 | `pages/employee-appointments/…spec.ts` | 4 |
| `guards/employee.guard.spec.ts` | 4 | `pages/employee-test-drives/…spec.ts` | 9 |
| `guards/manager.guard.spec.ts` | 5 | `pages/employee-home/…spec.ts` | 3 |
| `components/site-header/…spec.ts` | 6 | `pages/manager-home/…spec.ts` | 2 |
| `components/search-bar/…spec.ts` | 4 | `pages/manager-inventory/…spec.ts` | 4 |
| `components/portal-header/…spec.ts` | 3 | `pages/sell-my-car/…spec.ts` | 7 |
| `components/quick-access-sidebar/…spec.ts` | 3 | `pages/spare-part-catalog/…spec.ts` | 4 |
| `components/price-breakdown/…spec.ts` | 2 | `pages/spare-part-detail/…spec.ts` | 4 |
| `pages/car-catalog/…spec.ts` | 5 | `pages/staff-management/…spec.ts` | 2 |
| `pages/car-detail/…spec.ts` | 4 | `pages/buy-car/…spec.ts` | 5 |
| | | **Total (24 archivos)** | **106** |

### Cobertura del backend

La **cobertura** mide qué parte del código se ejecutó al menos una vez mientras corrían las pruebas automáticas. Que el backend tenga 74.2 % de sentencias significa que, al correr las 192 pruebas, se ejecutaron 1 282 de sus 1 728 instrucciones; las otras 446 nunca se ejecutaron en ninguna prueba.

Se midió el 2026-11-28 con `npx vitest run --coverage` (equivale a `npm run test:coverage`) y el reporte se guardó fuera del repositorio:

| Métrica | Valor | Qué mide |
| --- | --- | --- |
| Sentencias | **74.18 %** (1 282 / 1 728) | Instrucciones ejecutadas |
| Líneas | 75.61 % | Líneas ejecutadas (casi igual que sentencias) |
| Funciones | 84.71 % | Funciones llamadas al menos una vez |
| Ramas | 63.73 % | Caminos de cada `if` y `else` recorridos. Es la más exigente: un `if` probado solo cuando es verdadero cuenta como media rama |

- **Al 100 %:** el motor de precios, `pricing.service.ts`, `managerAlert.service.ts`, la tarea de 72 h, `rateLimit.ts`, todas las rutas y las utilidades (`transaction`, `schedule`, `manageToken`, `logger`).
- **Lo menos cubierto:**
  - `testDrive.repository.ts` (2.6 %) y `sparePart.repository.ts` (2.9 %): sus pruebas usan repositorios falsos.
  - `userController.ts` (21 %): solo el login tiene pruebas.
  - `appointment.service.ts` (35 %) y `car.repository.ts` (38 %).
- **Frontend:** no se midió; el comando sería `ng test --coverage`.

**Para qué sirve la cobertura:**

1. **Muestra qué código nunca se ha probado.** Si una línea no se ejecuta en ninguna prueba, nadie ha comprobado automáticamente que funcione. En CarWeb, la administración de personal (`userController.ts`, salvo el login) casi no tiene pruebas.
2. **Indica dónde escribir la siguiente prueba.** El reporte da los números de línea sin cubrir, así que se puede ir directo a lo más riesgoso.
3. **Mide el avance.** Pasó de 60 % a 74 % con el Flujo 4 y las pruebas de seguridad; así el equipo puede demostrar que mejoró su red de seguridad.
4. **Avisa cuando se agrega código sin pruebas.** Si la cobertura baja después de un cambio, el código nuevo no está probado.

**Lo que la cobertura NO dice:**

- **Que el código esté bien.** Una línea puede ejecutarse en una prueba que no revisa el resultado correcto. Ejemplo real: `SparePartController.createStockMovement` está cubierto, pero sus pruebas usan un repositorio falso, así que no detectan que el `INSERT` de `sparePart.repository.ts` usa columnas que no existen (`staff_id`, `staff_role`). Tiene cobertura y aun así falla contra MySQL. Por eso valen tanto las pruebas contra MySQL real del Flujo 4.
- **Que la meta sea 100 %.** En proyectos como este se suele pedir entre 70 % y 80 %, empezando por la lógica de negocio y la seguridad, no por el código trivial.

> **Para la presentación:** "Tenemos 298 pruebas y 74 % de cobertura en el backend. El motor de precios y la tarea de 72 horas están al 100 %, y el Flujo 4 se prueba contra una base MySQL real, incluida una carrera de dos clientes por el mismo auto. Lo menos probado son los repositorios de módulos anteriores, que hoy solo se prueban con dobles."

#### Prueba de integración

> **En una frase:** una prueba que revisa que varias piezas funcionen **juntas**, no una función aislada.

| Pregunta | Respuesta |
| --- | --- |
| **¿Qué es?** | Una prueba que ejercita varias capas reales a la vez; solo se simulan los bordes externos (base de datos, disco, red), o ni siquiera esos. |
| **¿Qué hace en CarWeb?** | Hay dos niveles. Las suites con Supertest levantan un `Server` real con router, *middleware* y controlador reales, y simulan solo el `pool`. `flow4.integration.test.ts` va más lejos: usa **MySQL real** en `carweb_test` y comprueba, por ejemplo, que de dos compras simultáneas del mismo auto solo una gana (T4.2). |
| **¿Cómo funciona?** | 1. `vi.mock` reemplaza `dbConnection.js` (o `testDatabase.ts` recrea `carweb_test`). <br>2. Se firma un JWT de prueba con un secreto falso (`vi.stubEnv`). <br>3. `request(app).post(...)` recorre todas las capas. <br>4. `expect` revisa el estado HTTP y, en la base real, las filas que quedaron. |
| **¿Dónde y cómo se utiliza?** | `tests/inventory.test.ts`, `Appointments.test.ts`, `login.test.ts`, `testDrives.test.ts`, `flow4.integration.test.ts` y otras. |
| **¿Qué pasa si se borra?** | La app sigue funcionando, pero un cambio que rompa permisos (por ejemplo, quitar `requireManager`) o la reserva del auto ya no lo detectaría ninguna prueba. |
| **¿Cómo se haría en otra tecnología?** | `pytest` con `app.test_client()` de Flask. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/tests/inventory.test.ts (líneas 9–14 y 33–39)
vi.mock("../src/conf/dbConnection.js", () => ({
  pool: { execute: vi.fn() },
}));
const secret = "inventory-test-secret";
const bearer = (role: string) => `Bearer ${jwt.sign({ role }, secret, { subject: "1" })}`;
// ...
  beforeEach(() => {
    vi.stubEnv("JWT_SECRET", secret);
    vi.mocked(pool.execute).mockReset();
    const routes = Router();
    routes.use("/cars", CarsRoutes);
    app = new Server({ port: 0, routes }).server;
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
| **¿Qué es?** | Un doble de prueba: imita la interfaz de una dependencia (la base, el disco) y registra sus llamadas. Un *fake* es parecido, pero con lógica propia simplificada. |
| **¿Qué hace en CarWeb?** | Dos estilos: *mocks* de `vi.fn()` para el `pool` y la conexión (`Appointments.test.ts`, `login.test.ts`), y repositorios *fake* en memoria que implementan la interfaz (`FakeTestDriveRepository` en `testDrives.test.ts`). |
| **¿Cómo funciona?** | `mockResolvedValueOnce` define, en orden, qué devuelve cada consulta. Luego `expect(connection.commit).toHaveBeenCalledTimes(1)` comprueba que hubo `commit` y no `rollback`. |
| **¿Dónde y cómo se utiliza?** | `tests/Appointments.test.ts:9-19` y `62-84`, `tests/testDrives.test.ts:17-51`, `tests/login.test.ts:12-14`, `tests/app.test.ts`. |
| **¿Qué pasa si se borra?** | Las pruebas intentarían conectarse a MySQL real y fallarían sin una base. **Ojo:** los *mocks* también ocultan errores reales, como las columnas `staff_id`/`staff_role` que no existen en `stock_movements`. |
| **¿Cómo se haría en otra tecnología?** | `unittest.mock.MagicMock` en Python. |

**En el código de CarWeb:**

```ts
// CarWebCode/backend/tests/Appointments.test.ts (líneas 63–81)
      connection.execute
        .mockResolvedValueOnce(appointmentRow("Pending")) //reads the appointment
        .mockResolvedValueOnce(OK) //status
        .mockResolvedValueOnce([[], []]) //no request made with this appointment (D9)
        .mockResolvedValueOnce(OK) //notification
        .mockResolvedValueOnce(OK); //log
      const res = await cancel(5, { token: TOKEN, confirm: true, reason: "i cannot attend" });
      expect(res.body).toEqual({
        message: "appointment has been cancelled", appointmentId: 5, status: "Cancelled", cancelledTradeId: null,
      });
      // ...
      expect(connection.commit).toHaveBeenCalledTimes(1);
```

**Alternativa básica (Python `unittest.mock`):**

```python
from unittest.mock import MagicMock

def test_cancel_commits_once():
    db = MagicMock()
    db.execute.return_value.fetchone.return_value = ("ana@mail.com", "Pending")
    cancel_appointment(db, 5, "token", reason="i cannot attend")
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
| Bloqueo de cuenta | Impedir el inicio de sesión de una cuenta durante un tiempo después de varios intentos fallidos. |
| CHECK | Restricción de SQL que obliga a que cada fila cumpla una condición. |
| Cliente-servidor | Arquitectura donde un programa (cliente) pide y otro (servidor) responde. |
| Cobertura | Porcentaje del código que se ejecuta al menos una vez durante las pruebas; indica qué falta probar, no si el código es correcto. |
| Cola de correos | Lista de correos que se envían en segundo plano, sin hacer esperar al usuario. |
| Columna generada | Columna cuyo valor calcula la base de datos a partir de otras columnas. |
| Componente | Pieza de pantalla de Angular con plantilla, lógica y estado. |
| CORS | Reglas del navegador para permitir que una página lea respuestas de otro dominio. |
| Controlador | Capa que recibe la petición HTTP, coordina el trabajo y escribe la respuesta. |
| Deadlock | Dos transacciones que se esperan mutuamente para siempre; MySQL cancela una de ellas. |
| Desglose de precio | Lista de conceptos (base, ajustes, cargos y descuentos) que suman el precio final. |
| DTO | *Data Transfer Object*: la forma (interfaz) de los datos que viajan entre capas. |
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
| Inyección de dependencias | Patrón en que una clase recibe lo que necesita desde afuera en lugar de crearlo. |
| Inyección SQL | Ataque que mete código SQL en un dato para alterar la consulta. |
| Interceptor | Función de Angular que modifica todas las peticiones HTTP; CarWeb no tiene. |
| JWT | *JSON Web Token*: credencial firmada que el servidor puede verificar sin guardar sesiones. |
| Lazy loading | Cargar el código de una página solo cuando el usuario la abre. |
| Límite de peticiones (*rate limiting*) | Contar las peticiones de una IP en un tiempo y rechazarlas (429) al pasarse. |
| Llave foránea | Columna que debe apuntar a una fila existente de otra tabla. |
| Middleware | Función que se ejecuta antes del controlador para revisar o modificar la petición. |
| Migración | Archivo que cambia el esquema de una base que ya existe, por ejemplo `005_login_lockout.sql`. |
| Mock | Objeto falso que reemplaza a uno real en una prueba. |
| Monolito modular | Una sola aplicación desplegada, dividida internamente en módulos del negocio. |
| MVC | Modelo-Vista-Controlador: separa datos, pantalla y lógica que atiende peticiones. |
| Observable | Objeto de RxJS que entrega valores con el tiempo; las peticiones de `HttpClient` lo devuelven. |
| ORM | Librería que traduce objetos del programa a tablas sin escribir SQL; CarWeb tiene Sequelize, pero no lo usa para consultas. |
| Pool de conexiones | Grupo de conexiones abiertas a la base que se reutilizan entre peticiones. |
| Proxy | Intermediario; en desarrollo, `ng serve` reenvía `/api` al backend. |
| Repositorio | Capa que encapsula el SQL de un módulo detrás de una interfaz. |
| Reserva de 72 horas | Tiempo que un auto queda apartado para el cliente que pidió comprarlo. |
| `rxResource` | Utilidad de Angular que carga datos con un Observable y expone `value`, `error` y `reload`. |
| Servicio | En el backend, clase con reglas de negocio; en Angular, clase compartida que habla con la API. |
| Signal | Valor reactivo de Angular; al cambiar, la pantalla se actualiza sola. |
| SPA | *Single Page Application*: una sola página que cambia su contenido sin recargar. |
| SSR | *Server-Side Rendering*: generar el HTML en el servidor. |
| Soft delete (baja lógica) | Marcar un registro como inactivo en vez de borrarlo. |
| Token de enlace | Valor secreto en la URL que identifica al cliente sin cuenta. |
| Transacción | Grupo de cambios que se guarda completo o no se guarda. |
| Trigger | Código que la base ejecuta sola ante un INSERT, UPDATE o DELETE. |
| TypeScript | JavaScript con tipos estáticos. |
| UNIQUE | Restricción que impide valores repetidos en una columna o combinación de columnas. |
| Validación | Revisar que un dato tenga el tipo, formato y rango correctos. |
| XSS | Ataque que inyecta *scripts* en una página para robar datos del usuario, como tokens en `sessionStorage`. |

---

## 12. Repaso de una página para antes de presentar

### El proyecto en 5 oraciones

1. CarWeb es un sistema web de compra-venta de autos usados para una sola agencia.
2. El cliente no tiene cuenta: agenda citas, aparta un auto 72 horas para comprarlo u ofrece el suyo, y todo lo administra con un enlace secreto.
3. El personal (Empleado y Gerente) inicia sesión con JWT para atender citas, agendar pruebas de manejo y administrar inventario, refacciones y personal.
4. Está hecho con Angular 22 + Tailwind en el frontend, Node.js + Express 5 en TypeScript en el backend y MySQL 8 con 15 tablas.
5. Tiene 298 pruebas automáticas que pasan, 35 de ellas contra MySQL real, y 74 % de cobertura de sentencias en el backend.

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
| bcrypt | Estándar para guardar contraseñas de forma segura. |
| express-rate-limit y helmet | Protección estándar contra fuerza bruta y cabeceras de seguridad con una línea cada una. |
| Vitest + Supertest | Rápido, compatible con TypeScript y sirve en ambos proyectos. |

### La arquitectura en 3 oraciones

1. Es cliente-servidor: Angular consume una API REST bajo `/api/v1`.
2. El backend es un monolito modular en capas: rutas → *middleware* → controladores → servicios → repositorios → MySQL, armado con inyección de dependencias en `routes/index.ts`.
3. Los precios salen de una función pura (`calculatePrice`); algunos módulos antiguos (inventario, cita del cliente, usuarios) todavía ponen el SQL en el controlador, y la base refuerza las reglas con restricciones.

### Un renglón por flujo

| Flujo | Qué hace | Punto más difícil |
| --- | --- | --- |
| 1. Acceso y catálogo | Login del personal, catálogo paginado y detalle | Bloqueo tras 3 intentos con el reloj de MySQL y rol firmado en el JWT |
| 2. Inventario | Alta, edición, precio y baja lógica de autos | No cambiar un auto con operación activa; el registro de movimientos falla por columnas mal nombradas |
| 3. Citas | Agendar, confirmar, mover y cancelar | Token con hash, `FOR UPDATE` contra dobles reservas y cancelación en cascada de la operación (D9) |
| 4. Compra-venta y precio | Cotización, compra con reserva de 72 h, oferta de venta y desglose | Un `UPDATE` condicional decide quién se queda el auto; el servidor siempre calcula el precio |
| 5. Atención en la agencia | Agendar pruebas de manejo (con sesión) | Detección de traslapes serializada por auto; inspección y documentos sin hacer |
| 6. Cierre | No implementado (solo ver la operación y cancelarla) | Las reglas solo existen en el esquema (aprobador debe ser Gerente) |
| 7. Refacciones e ingresos | Catálogo y alta de refacciones | Falta compra y reporte; recibos solo en tabla de lectura |

### Las 10 decisiones técnicas más importantes

| # | Decisión | Justificación |
| --- | --- | --- |
| 1 | El cliente no tiene cuenta; se identifica con un token de enlace | Menos fricción para el cliente; los datos personales viven solo en `appointments`. |
| 2 | Guardar solo el SHA-256 del token | Si se filtra la base, los enlaces no sirven. |
| 3 | Apartar el auto con un `UPDATE ... WHERE status = 'Available'` | Solo una petición puede ganar, aunque lleguen dos al mismo tiempo. |
| 4 | El precio lo calcula siempre el servidor con una función pura | El cliente no puede imponer un precio y el cálculo es fácil de probar. |
| 5 | Reglas también en MySQL (CHECK, UNIQUE, FK compuesta, triggers) | La base protege los datos aunque el código tenga un error. |
| 6 | Columna generada `active_car_id` con UNIQUE | Un auto solo puede tener una operación activa (MySQL no tiene índices parciales). |
| 7 | Correos encolados **después** del `COMMIT` | Un correo lento o fallido nunca deshace ni retrasa la solicitud. |
| 8 | Repositorios detrás de interfaces e inyección manual | Permite probar servicios con repositorios falsos. |
| 9 | Bloqueo por cuenta + límite por IP en el login | Frena la fuerza bruta venga de una IP o de muchas. |
| 10 | Tarea de reservas con `setInterval` en el backend | No depende del `event_scheduler` de MySQL y está cubierta por pruebas. |

---

## 13. Diferencias entre la documentación y el código

Lista de lo que la documentación (o la descripción del proyecto) promete y el código **no** hace igual. Úsala para no prometer de más. Refleja la rama `Development` al día con `origin/Development` (PR #36) más los cambios de seguridad del 2026-11-28, que todavía no están en ningún commit.

### Flujos y funciones

| Documentado | Código |
| --- | --- |
| Flujo 5: inspección (US-15) y verificación de documentos (US-16) | No existen. `recalculateForTrade` está lista para la inspección, pero ningún *endpoint* la usa. Los documentos se crean como `Pending` y nadie los marca como recibidos. |
| Flujo 6: registrar compra y venta, aprobar operaciones y generar contrato en PDF | No existe; no hay librería de PDF. Solo hay `GET /trades/:id` para el personal y la cancelación del cliente. |
| Flujo 7: comprar refacciones (US-12) y consultar recibos e ingresos (US-23) | Solo catálogo, alta y tabla de recibos de solo lectura, sin totales. |
| US-21: totales por estado y valor del inventario | No hay totales en `manager-inventory`. |
| US-22: movimientos de autos y movimiento automático al aprobar una operación | Solo movimientos de refacciones, y fallan contra MySQL (columnas `staff_id`/`staff_role` en vez de `manager_id`/`manager_role`). La vista `/manager/data/stock-movements` falla por lo mismo. |
| Correos de confirmación (citas y solicitudes) | Existe la cola de correos, pero `LogMailer` solo los escribe en el log. Además, **agendar una cita normal no encola ningún correo**: el enlace se muestra en pantalla. |
| US-06/US-07: registrar en bitácora la acción `Created` | Solo se registran `Modified` y `Cancelled`. |
| US-07: validar horario de atención al mover la cita | El backend del cliente no lo valida; solo el navegador. |
| US-14: registrar inicio, fin y observaciones de la prueba | Solo se agenda; no se cambia el estado del auto ni se revisa `test_drive_authorized`. |
| `notifications` "la pantalla del empleado las puede leer" | Se escriben, pero ninguna pantalla ni *endpoint* las muestra. |
| Numeración de historias | El código usa US-09 compra, US-10 venta y US-11 desglose; `frontend/src/app/services/sale-offer.service.ts:13` todavía dice US-19. |

### Seguridad

| Documentado (`Documentation/Tecnical_Data/Security.md`, historias) | Código |
| --- | --- |
| JWT en cookie `httpOnly` (descripción del proyecto) | JWT en cabecera `Authorization`, guardado en `sessionStorage`. |
| Sesión que expira por 30 minutos de inactividad | El token dura 8 horas fijas; `sessionStorage` se borra al cerrar la pestaña. |
| Bitácora de intentos de inicio de sesión (fecha, IP, resultado) | No existe. |
| Rol "Customer" con permisos | No hay cuentas de cliente (decisión de diseño posterior). |
| Movimientos de stock solo por el Gerente (`RecordStockInAndStockOut`, esquema) | La ruta deja entrar a Empleados (`requireStaff`). |
| Bloqueo de 15 min tras 3 intentos, límite de peticiones, cabeceras y CORS | **Ya existen** (cambios del 2026-11-28, sin commit). Cada integrante debe correr `sql/migrations/005_login_lockout.sql`. |

### Tecnología y base de datos

| Documentado | Código |
| --- | --- |
| Base de datos de 12 tablas (descripción del proyecto) | `schema.sql` crea **15**: se agregaron `trade_logs`, `appointment_logs` y `notifications`. El `README.md` también dice 12. |
| Backend en Java 17 y PDFs generados en Java (`TechnologyStacks.md`, `Architecture.md`) | Todo el backend es Node.js + TypeScript; no hay Java ni PDFs. |
| Acceso a datos con Prisma u ORM | `mysql2` con SQL directo; Sequelize instalado solo para probar la conexión. |
| Validación con esquemas (`zod`) | Funciones propias; `express-validator` instalado pero sin uso. |
| Pruebas con Jest | Vitest (backend y frontend). |
| `node-cron`, `multer`, `file-type`, `nodemailer` | No se usan: `setInterval`, fotos en base64, revisión propia de bytes y `LogMailer`. |
| Docker y GitHub Actions | No existen. |
| Interceptor HTTP en Angular | No existe; cada servicio arma la cabecera. |
| Migraciones | Solo hay dos (`004_flow4_payment_method.sql` y `005_login_lockout.sql`); el resto del esquema vive en `schema.sql`. |
| `npm run dev` con `nodemon` | Se usa `tsx --watch`; `nodemon` está instalado sin uso. |
