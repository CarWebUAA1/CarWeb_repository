# CarWeb

## Requisitos

- [Node.js](https://nodejs.org/) 22 o superior (incluye npm)
- **MySQL 8.0.16 o superior** (incluye 8.4 LTS). XAMPP/MariaDB **no** sirve: el esquema usa la collation `utf8mb4_0900_ai_ci`, que solo existe en MySQL 8
- [MySQL Workbench](https://dev.mysql.com/downloads/workbench/) o [DBeaver](https://dbeaver.io/) para ejecutar los scripts SQL

## 1. Base de datos

1. Conéctate a `localhost:3306` con el usuario `root` (MySQL Server corre como servicio de Windows):
   - **Workbench:** usa la conexión *Local instance* o créala con el botón **+**.
   - **DBeaver:** Nueva conexión → **MySQL**, con el campo *Database* vacío.
2. Ejecuta los scripts completos, en este orden (el primero crea la base `carweb`):
   1. `CarWebCode/sql/schema.sql`: crea la base y las 16 tablas.
   2. `CarWebCode/sql/seed.sql`: carga datos de prueba. Los usuarios del personal entran con la contraseña de desarrollo `DevPassword123!` (por ejemplo, `ana.torres@carweb.test`).

   | Cliente | Abrir el script | Ejecutarlo completo |
   |---|---|---|
   | Workbench | File → Open SQL Script | **Ctrl + Shift + Enter** (o el rayo ⚡) |
   | DBeaver | Editor SQL → Abrir script SQL | **Alt + X** |

   No uses **Ctrl + Enter**: en los dos clientes solo ejecuta una sentencia.

   Si tu base se creó con un `schema.sql` anterior, no la borres: sigue la sección [Si ya tenías el proyecto](#si-ya-tenías-el-proyecto-actualizar-después-de-un-git-pull).

   Si ya tenías la base vieja (`CarWeb`, con las tablas `Cars`, `User`…), respáldala y bórrala antes. En Windows `CarWeb` y `carweb` son la misma base, y `schema.sql` falla si encuentra tablas con el mismo nombre.

## 2. Backend (puerto 3000)

```bash
cd CarWebCode/backend
npm install
```

Copia `.env.example` a un archivo nuevo `.env`, pon tu contraseña de MySQL y una clave para firmar las sesiones:

```env
PORT=3000
DB_USER=root
DB_PORT=3306
DB_HOST=localhost
DB_PASSWORD=tu_contraseña
DB_NAME=carweb
JWT_SECRET=pega_aqui_la_clave_generada
FRONTEND_ORIGIN=http://localhost:4200
```

- **`JWT_SECRET`** es obligatoria: sin ella el inicio de sesión responde 500. Genera una clave aleatoria con `node -e "console.log(require('node:crypto').randomBytes(64).toString('hex'))"`. Nunca la subas a Git ni la compartas.
- **`FRONTEND_ORIGIN`** es el único origen que el navegador deja leer las respuestas de la API (CORS). Si no la pones, vale `http://localhost:4200`.
- **Opcionales (flujo 6):** `STORAGE_FOLDER` es la carpeta privada donde se guardan los contratos en PDF (si no la pones, es `CarWebCode/backend/storage`; Git la ignora). `AGENCY_NAME`, `AGENCY_ADDRESS` y `AGENCY_PHONE` son los datos de la agencia que se imprimen en el contrato; si no los pones, se usan unos de ejemplo.

Arranca el servidor:

```bash
npm run dev
```

Debe aparecer `server running on port: 3000`.

## 3. Frontend (puerto 4200)

En otra terminal:

```bash
cd CarWebCode/frontend
npm install
npm start
```

Abre http://localhost:4200

El frontend reenvía las peticiones `/api` al backend del puerto 3000 (`proxy.conf.json`), así que **el backend tiene que estar corriendo**.

## Si ya tenías el proyecto: actualizar después de un `git pull`

Haz esto cada vez que bajes cambios de otros integrantes.

1. **Baja los cambios** con `git pull`.
2. **Instala las dependencias nuevas** en las dos carpetas. Por ejemplo, el flujo 6 agregó `pdfkit` y la seguridad agregó `helmet`; sin ellas el backend no arranca.

   ```bash
   cd CarWebCode/backend && npm install
   cd ../frontend && npm install
   ```

3. **Revisa qué migraciones te faltan.** Abre tu base `carweb` en Workbench o DBeaver y ejecuta cada consulta. Si una no devuelve ninguna fila, te falta esa migración:

   | Migración | Qué agrega | Consulta para saber si ya la tienes |
   |---|---|---|
   | `004_flow4_payment_method.sql` | Forma de pago de la operación (flujo 4) | `SHOW COLUMNS FROM carweb.trades LIKE 'payment_method';` |
   | `005_login_lockout.sql` | Bloqueo tras 3 intentos fallidos de login | `SHOW COLUMNS FROM carweb.staff LIKE 'failed_attempts';` |
   | `006_flow6_closing.sql` | Pago, motivos y fechas del cierre, y contadores de contratos y recibos (flujo 6) | `SHOW TABLES FROM carweb LIKE 'document_counters';` |

4. **Ejecuta completas las que te falten**, en orden y una sola vez, igual que en la sección 1 (**Ctrl + Shift + Enter** en Workbench, **Alt + X** en DBeaver). Están en `CarWebCode/sql/migrations/`. Si ejecutas una dos veces, MySQL responde `Duplicate column name` o `Table already exists`: no pasa nada, ya la tenías.

   Otra opción, si no te importa perder los datos que agregaste a mano: borra la base con `DROP DATABASE carweb;` y vuelve a ejecutar `schema.sql` y `seed.sql`, que ya traen todas las migraciones. Sin borrarla antes, `schema.sql` falla porque las tablas ya existen.

5. **Revisa tu `.env`** contra `.env.example` por si hay variables nuevas (sección 2).
6. **Reinicia el backend** (`Ctrl + C` y `npm run dev`) y el frontend.

## Probar el flujo 6 (cierre de una operación)

Con la base actualizada, el backend y el frontend corriendo:

1. **Crea una operación como cliente** (sin iniciar sesión): en el catálogo elige un auto y pulsa *Request to buy*, o vende tu auto en *Sell your car*.
2. **Entra como empleado:** `ana.torres@carweb.test` con la contraseña `DevPassword123!`, y abre **Trades**.
   - El filtro *Assigned to me* viene activo. Si no ves la operación, quítalo: se asigna al empleado con menos operaciones.
3. **Abre la operación con *Open*** y completa lo que pide la lista *Before registering*:
   - Pulsa *Mark as attended* en la cita.
   - Marca cada documento como *Received*.
   - Llena el formulario y pulsa *Record inspection*.
4. **Registra la operación:** escribe una referencia de pago (por ejemplo, `SPEI-123456`) y pulsa **Register**.
   - Se genera el contrato `CT-2026-0003`, que puedes ver o descargar.
   - Si cambias el precio calculado, aparece el aviso de precio negociado.
5. **Cierra sesión y entra como gerente:** `maria.lopez@carweb.test`, con la misma contraseña, y abre **Approvals**. Desde ahí puedes:
   - **Aprobar:** se genera el recibo `RC-2026-0003`. Si es la venta del auto de un cliente, primero pide el precio de venta al público.
   - **Rechazar:** pide un motivo.
   - **Devolver al empleado:** pide comentarios.

Los correos todavía no se envían de verdad: aparecen en la terminal del backend como líneas `mail.sent`.

## Pruebas

```bash
cd CarWebCode/backend && npm test
cd CarWebCode/frontend && npm test
```

- **En Windows, corre las pruebas del backend desde PowerShell o CMD.** En Git Bash fallan todas por la ruta `d:` en minúscula.
- **Las pruebas de integración de los flujos 4 y 6 usan MySQL real.** Toman los datos de conexión de tu `.env` y crean sus propias bases, `carweb_test` y `carweb_test_flow6`, que borran y vuelven a crear en cada corrida. Tu base `carweb` nunca se toca. El usuario de MySQL necesita permiso para crear y borrar bases (`root` lo tiene). Si MySQL no está encendido, esas pruebas se saltan con un aviso, en vez de fallar.
- **Cobertura:** `npm run test:coverage` en `CarWebCode/backend`. El reporte queda en `coverage/`, que Git ignora.
