# Deploy de Mangiar (producción)

Todo corre en **un servidor** (Linode / Akamai Cloud, región São Paulo) con Docker Compose:

| Servicio   | Qué es                                                                 | Expuesto a internet |
|------------|------------------------------------------------------------------------|---------------------|
| `caddy`    | HTTPS automático (Let's Encrypt), proxy de la API, web estática y descargas | 80 / 443            |
| `api`      | NestJS (`apps/api/Dockerfile`). Corre las migraciones al arrancar        | no (solo vía Caddy) |
| `web`      | Web pública Astro SSR (`apps/web/Dockerfile`): home de venta + `/<slug>/carta` | no (solo vía Caddy) |
| `postgres` | Postgres 16                                                            | **no**              |
| `redis`    | Redis 7 con contraseña                                                 | **no**              |

Dominios: `https://app.<dominio>` (web, links de los mails, descargas del instalador),
`https://api.<dominio>` (API + WebSockets) y `https://<dominio>` (web pública: home de venta y las
cartas que abren los QR, `https://<dominio>/<slug-del-restaurante>/carta/<carta>`).

---

## 1. Preparar el servidor (una sola vez)

**En Linode:** plan Shared CPU "Linode 4 GB", región São Paulo, Ubuntu 24.04 LTS, con tu clave SSH.
Activar **Backups**. Crear un **Cloud Firewall** que solo permita entrada TCP 22, 80, 443 (y UDP 443) y asignarlo al Linode.

**En el DNS del dominio:** registros `A` de `app.<dominio>`, `api.<dominio>` y del dominio raíz (`<dominio>`, `WEB_DOMAIN`) → IP del Linode.
Tienen que estar propagados **antes** del primer arranque, o Caddy no puede sacar los certificados.

**En el servidor** (como root):

```bash
# Usuario de deploy sin contraseña, con tu clave SSH
adduser --disabled-password --gecos "" deploy
mkdir -p /home/deploy/.ssh && cp ~/.ssh/authorized_keys /home/deploy/.ssh/ && chown -R deploy:deploy /home/deploy/.ssh

# SSH solo con clave
sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/; s/^#\?PermitRootLogin.*/PermitRootLogin prohibit-password/' /etc/ssh/sshd_config
systemctl restart ssh

# Actualizaciones de seguridad automáticas
apt update && apt -y upgrade && apt -y install unattended-upgrades git rclone
dpkg-reconfigure -plow unattended-upgrades

# Docker (repo oficial)
curl -fsSL https://get.docker.com | sh
usermod -aG docker deploy

# Carpetas que sirve Caddy
mkdir -p /srv/mangiar/web /srv/mangiar/downloads /opt/mangiar
chown -R deploy:deploy /srv/mangiar /opt/mangiar
```

**Como `deploy`:**

```bash
git clone git@github.com:napestudio/<repo>.git /opt/mangiar   # o https con un token de solo lectura
cd /opt/mangiar
cp deploy/.env.example deploy/.env
nano deploy/.env    # completar TODO (ver los comentarios del archivo)
chmod 600 deploy/.env
```

Generar los secretos **en el servidor**, y guardarlos también en el gestor de contraseñas:

```bash
openssl rand -hex 24      # POSTGRES_PASSWORD, REDIS_PASSWORD (hex: van dentro de URLs)
openssl rand -hex 32      # JWT_ACCESS_SECRET, JWT_REFRESH_SECRET (uno distinto para cada uno)
openssl rand -base64 32   # FISCAL_ENCRYPTION_KEY
```

> ⚠️ **`FISCAL_ENCRYPTION_KEY`** cifra los certificados y claves de AFIP de todos los restaurantes.
> Si se pierde, cada restaurante tiene que volver a cargar su certificado. Guardala **fuera del servidor**
> y separada de los backups de la base (un backup + la clave juntos = las claves de AFIP en claro).

**Mails (Resend):** crear la cuenta, verificar el dominio (registros SPF/DKIM que indica Resend) y poner la
API key en `RESEND_API_KEY`. Los mails salen por HTTPS, así que no hace falta pedirle a Linode que
desbloquee el SMTP.

## 2. Deploy

```bash
cd /opt/mangiar && ./deploy/deploy.sh
```

Hace: `git pull` de `main` → build de las imágenes de la API y de la web pública → `docker compose up -d` (las migraciones
pendientes corren solas al arrancar la API) → build de la web con `VITE_API_URL=https://api.<dominio>` →
copia a `/srv/mangiar/web` → espera a que `https://api.<dominio>/health` responda.

Comandos útiles (desde `/opt/mangiar`):

```bash
C="docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env"
$C ps
$C logs -f api
$C logs -f web
$C restart api
```

## 3. Dar de alta un restaurante (invitación)

El registro solo funciona con un link de invitación de un solo uso:

```bash
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env exec api \
  node dist/src/cli/create-invite.js --email dueño@restaurante.com --days 7
```

Imprime el link y, si pasaste `--email`, se lo manda por mail (y el registro exige ese email).
Sin `--email`, el link sirve para cualquier email: mandalo vos por WhatsApp/mail.

## 4. Backups

```bash
rclone config   # crear un remote "linode" tipo S3, provider "Linode", con las keys de Object Storage
crontab -e      # agregar:
15 4 * * * /opt/mangiar/deploy/backup.sh >> /var/log/mangiar-backup.log 2>&1
```

`backup.sh` hace `pg_dump` comprimido, lo sube a `BACKUP_RCLONE_TARGET` y borra los de más de
`BACKUP_RETENTION_DAYS` días. **Probá restaurar uno** antes de confiar en ellos:

```bash
gunzip -c mangiar-XXXX.sql.gz | docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env \
  exec -T postgres psql -U mangiar -d <base_de_prueba>
```

## 5. Publicar una versión del escritorio (Windows)

En tu PC (Windows), desde la raíz del repo:

1. Subir `"version"` en `apps/desktop/package.json` (ej. `1.0.0` → `1.0.1`). **Sin esto nadie se actualiza.**
2. Buildear (en PowerShell):

   ```powershell
   $env:MANGIAR_API_URL = "https://api.<dominio>"
   $env:MANGIAR_UPDATES_URL = "https://app.<dominio>/downloads"
   pnpm --filter desktop release
   ```

3. Subir al servidor los 3 archivos de `apps/desktop/release/`:

   ```powershell
   scp "apps/desktop/release/Mangi.ar Setup 1.0.1.exe" "apps/desktop/release/Mangi.ar Setup 1.0.1.exe.blockmap" apps/desktop/release/latest.yml deploy@<ip>:/srv/mangiar/downloads/
   ```

   Subí `latest.yml` **último**: es lo que consultan las PCs, y si apunta a un `.exe` que todavía no
   terminó de subir, la actualización falla.

Cada PC busca si hay versión nueva al abrir la app, pero **no la descarga sola**: un ADMIN la descarga e
instala desde **Configuración → Versión** (el link muestra un punto cuando hay una disponible). Si la descarga
y no reinicia, se instala al cerrar la app. Detalle en la skill `mangiar-versioning`. Link de descarga para instalaciones nuevas:
`https://app.<dominio>/downloads/Mangi.ar Setup <versión>.exe`.

> El instalador no está firmado: la primera vez Windows muestra "Windows protegió su PC". Se instala con
> "Más información" → "Ejecutar de todos modos". La firma de código queda para más adelante.

## Web pública y QR de las cartas

- `apps/web` (Astro SSR) habla con la API por la red interna (`API_URL=http://api:3000`); no pasa
  por Caddy ni necesita CORS. Reenvía la IP del visitante en `X-Forwarded-For` para el límite por IP
  de `/public/*` (120 por minuto).
- La API arma la URL de cada QR con `PUBLIC_WEB_URL` (= `https://${WEB_DOMAIN}` en el compose). **Si
  se cambia el dominio, todos los QR ya impresos dejan de funcionar** — elegirlo bien desde el día uno.
- Los slugs de restaurante que chocan con rutas de la web (`carta`, `precios`, `login`, …) están
  reservados en `RESERVED_SLUGS` (`packages/shared/src/constants.ts`); al agregar una ruta de primer
  nivel a la web, sumarla ahí antes.

## Notas

- Si `electron-builder` falla con `spawn powershell.exe ENOENT`, agregá Windows PowerShell al PATH de esa
  terminal: `$env:Path = "$env:SystemRoot\System32\WindowsPowerShell\v1.0;$env:Path"`.
- La imagen de la API incluye devDependencies (el CLI de Prisma se usa al arrancar) y herramientas de
  compilación (`better-sqlite3` llega como peer opcional de `prisma`). Es pesada a propósito: es más simple
  y confiable que `pnpm deploy` en un workspace.
