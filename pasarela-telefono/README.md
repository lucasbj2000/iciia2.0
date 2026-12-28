# Pasarela telefónica IMPAR

Tiene dos modos:

- **Central IP** (`PASARELA_MODO=central`): corre en el servidor del CRM y se registra como un
  interno de la central de la empresa (por ejemplo, el Grandstream GCC6010W). Ver «Modo central».
- **Bluetooth** (predeterminado): una computadora de la sucursal emparejada con un celular con chip.

## Modo central (servidor del CRM)

1. **En la central:** el interno (por ejemplo 801) tiene que existir, y las llamadas entrantes que
   querés atender desde el CRM tienen que sonar en ese interno (ruta entrante o grupo de timbrado).
   Conviene permitir el puerto SIP solo desde la IP del servidor del CRM.
2. **Token:** en el CRM, «Llamadas · Prueba» → «Pasarela telefónica» → «Generar token».
3. **Instalar en el servidor:** `bash /opt/iciia-crm/pasarela-telefono/instalar-central.sh`
4. **Completar** `pasarela.env`: `PASARELA_TOKEN` y `SIP_CLAVE` (la contraseña del interno).
5. **Probar:** `cd /opt/iciia-crm/pasarela-telefono && node pasarela.mjs --probar`
   Tiene que decir «Central: registrada como interno 801» y «CRM: conexión y token correctos».
6. **Dejarla funcionando:** `pm2 start /opt/iciia-crm/pasarela-telefono/pasarela.mjs --name pasarela-central --cwd /opt/iciia-crm/pasarela-telefono && pm2 save`

Un interno atiende una llamada a la vez. Los números se marcan en formato local (0981…);
`SIP_PREFIJO_SALIDA` agrega un prefijo si la central lo pide. `SIP_FORMATO_NUMERO` elige cómo se marcan los celulares de Paraguay (`local` 0981…, `nacional` 981…, `internacional` 595…, `mas` +595…, `00` 00595…). Si la central responde que no tiene ruta (404), la pasarela
prueba sola los demás formatos, salvo `00`, y se queda con el que funcione (`SIP_PROBAR_FORMATOS=no` lo evita).

### Entran llamadas pero no salen

Recibir y llamar son permisos distintos en la central. El CRM muestra el motivo al terminar la llamada, y
`pm2 logs pasarela-central` muestra qué respondió la central a cada formato:

- **404 en todos los formatos:** ninguna ruta saliente acepta números externos para ese interno. En la central, en
  las **rutas salientes**, tiene que haber una ruta hacia la troncal cuyo patrón acepte `09XXXXXXXX` y que incluya al interno.
- **403:** la ruta existe pero el interno no tiene privilegio para usarla. Subile el **permiso de llamada** al de la ruta.
- **503 u otro 5xx:** la ruta existe pero la troncal no está disponible.
- **Si desde los teléfonos de la oficina se marca un número antes** (por ejemplo 9): `SIP_PREFIJO_SALIDA=9`.

Para separar el problema, llamá desde el panel a otro interno (por ejemplo 802): si eso funciona y un celular no, falta la ruta saliente.

## Modo Bluetooth

Conecta un celular con chip de IMPAR al CRM. La computadora de la sucursal se empareja por
Bluetooth con el celular, como si fuera el manos libres de un auto. Así el CRM puede:

- avisar las llamadas que entran al chip, y que el agente las atienda desde el navegador;
- hacer llamadas desde la ficha del cliente, por la línea del chip;
- crear la negociación sola cuando llama un número nuevo, con el sello de teléfono;
- guardar cada llamada en el historial.

El audio viaja directo entre la pasarela y el navegador del agente (WebRTC). Por ahora es una
prueba: solo el administrador probador ve y atiende estas llamadas.

## Qué hace falta

- **Una computadora con Linux y Bluetooth**, que quede encendida en la sucursal. Sirve una
  Raspberry Pi 4 o 5 con **Raspberry Pi OS (Trixie)**, o una mini PC con **Debian 13**.
  Hace falta PipeWire 1.4 o superior, que es la versión que trae la telefonía por Bluetooth.
- **Un celular Android con el chip de IMPAR**, que quede fijo al lado de la computadora y
  enchufado al cargador.
- Internet en la sucursal.

Un celular atiende una sola llamada a la vez. Para dos llamadas simultáneas hacen falta dos
celulares con dos chips (y dos pasarelas).

## Instalación

1. **Generá el token en el CRM.** Entrá con el usuario administrador y abrí
   «Llamadas · Prueba» → «Pasarela telefónica» → «Generar token». Copialo: se muestra una sola vez.
2. **Copiá esta carpeta a la computadora** (por ejemplo con un pendrive o `git clone`).
3. **Instalá**, con tu usuario normal (no como root):

   ```bash
   bash instalar.sh
   ```

4. **Emparejá el celular.** En el celular activá el Bluetooth y dejalo visible. En la computadora:

   ```bash
   bluetoothctl
   power on
   agent on
   scan on            # esperá a ver el nombre del celular y copiá su dirección XX:XX:XX:XX:XX:XX
   pair XX:XX:XX:XX:XX:XX
   trust XX:XX:XX:XX:XX:XX
   connect XX:XX:XX:XX:XX:XX
   exit
   ```

   En el celular, en los ajustes de Bluetooth de esa computadora, dejá activado
   **«Llamadas telefónicas»**.
5. **Pegá el token** en `~/pasarela-telefono/pasarela.env`, en la línea `PASARELA_TOKEN=`.
6. **Probá** sin llamar a nadie:

   ```bash
   cd ~/pasarela-telefono && node pasarela.mjs --probar
   ```

   Tiene que decir «Telefonía: celular conectado» y «CRM: conexión y token correctos».
7. **Dejala funcionando siempre** (arranca sola al prender la computadora):

   ```bash
   systemctl --user enable --now pasarela-telefono
   ```

   Para ver qué está haciendo: `journalctl --user -u pasarela-telefono -f`.
   Los registros nunca muestran números de teléfono.

## Si algo no anda

- **«El servicio de telefonía de PipeWire no responde»**: el celular no está conectado por
  Bluetooth o PipeWire es anterior a 1.4. Revisá con `pipewire --version` y volvé a conectar el
  celular con `bluetoothctl connect XX:XX…`.
- **«No apareció el audio Bluetooth del celular»**: en el celular, en el Bluetooth de esa
  computadora, activá «Llamadas telefónicas».
- **La llamada conecta pero no se escucha**: el navegador del agente y la pasarela no logran
  conectarse directo (redes distintas con NAT estricto). Se resuelve con un servidor TURN:
  completá `TURN_URL`, `TURN_USUARIO` y `TURN_CLAVE` en `pasarela.env`.
- **El CRM dice que la pasarela no está conectada**: revisá que la computadora tenga internet y
  que el servicio esté activo (`systemctl --user status pasarela-telefono`).
- **Cambiar el token**: generá uno nuevo en el CRM (el anterior deja de valer al instante),
  pegalo en `pasarela.env` y reiniciá con `systemctl --user restart pasarela-telefono`.

## Probar sin celular

- **Tono de prueba:** con `PASARELA_AUDIO=tono node pasarela.mjs`, cuando el agente atiende escucha un
  tono de 440 Hz en vez del celular, y la pasarela muestra cuánto audio le llega del navegador.
  Sirve para comprobar la red entre la sucursal y el CRM antes de instalar el celular.
- **Celular simulado (para desarrollo):** `pruebas/telefonia_falsa.py` imita el servicio de telefonía
  de PipeWire en un bus D-Bus propio (necesita `pip install dbus-fast`). Con
  `busctl --user call org.pipewire.Telephony / impar.Prueba Simular s 0981123456` simula una llamada
  entrante y con `… impar.Prueba Cortar` simula que el cliente corta.
