# 07 · Guion de la demo: cadena de sellos

Sigue en orden el checklist de la especificación del profesor (página 8 del PDF). Para cada punto dice
qué abrir y qué decir. Duración: unos 10 minutos.

## Antes de empezar

- Sitio: <https://cacaopass.vercel.app>. Entra al panel en otra pestaña (`/login`).
- Ten a mano el diagrama [diagramas/cadena-de-sellos.svg](diagramas/cadena-de-sellos.svg) (ábrelo en el
  navegador o ponlo en una diapositiva).
- Ten abierto el **SQL Editor** de Supabase para el punto 9.
- Ten el celular listo para escanear el QR.

| Lote         | Para qué sirve en la demo                                                     |
| ------------ | ----------------------------------------------------------------------------- |
| `LT-26-0007` | El lote completo: 5 etapas selladas, todo verificado (el «CACAO-2026-001»)    |
| `LT-26-0008` | 3 etapas selladas y la 4 en borrador: sirve para mostrar las reglas           |
| `LT-26-0009` | Alterado: se reemplazó el PDF de la ficha de fermentación (etapa 2)           |
| `LT-26-0010` | Alterado: se cambió la humedad de la etapa de calidad (4) en la base de datos |

> Si vuelves a crear los lotes (`npm run lotes:ejemplo -- --reiniciar`), los códigos cambian: el script
> los imprime al final. Actualiza esta tabla.

---

## 0. La idea, con el diagrama (1 min)

Muestra el diagrama de la cadena.

> «Cada etapa del lote se resume en un hash SHA-256: sus datos, la huella de cada documento y el hash
> de la etapa anterior. Ese hash se graba en Polygon. Como cada etapa incluye el hash de la anterior,
> forman una cadena: si alguien cambia la etapa 2, su hash cambia y la 3, la 4 y la 5 dejan de
> coincidir. La etapa 1 apunta al génesis, que son 64 ceros.»

## 1. Catálogo de tipos de documento cargado

Panel → `LT-26-0008` → **Continuar: etapa 4** (Calidad y almacenamiento).

> «Cada etapa tiene su lista de documentos según el INIA y los requisitos de exportación a la UE: aquí,
> la ficha de prueba de corte y el análisis de cadmio, los dos obligatorios. En la exportación están la
> guía de remisión, el certificado fitosanitario de Senasa y la factura, y como opcional la declaración
> de diligencia debida del EUDR.»

Señala la marca **Obligatorio** y el emisor de cada documento.

## 2. Lote con las 5 etapas llenas y al menos un documento por etapa

Abre la página pública: `/lote/LT-26-0007/recorrido`.

> «Este es el lote completo: cosecha y quiebra, fermentación, secado, calidad y exportación. Cada una con
> su fecha, quién la registró, sus datos clave y sus documentos, que se pueden descargar.»

## 3. Cada documento muestra su SHA-256 (64 caracteres hex)

Pasa el mouse sobre la huella abreviada de un documento (`d45d…8f52`): el `title` muestra los 64
caracteres. En el panel, la etapa sellada los muestra completos.

> «Cada archivo tiene su propia huella, calculada sobre sus bytes exactos al subirlo.»

**Si preguntan «¿por qué 64 caracteres y no 296 dígitos?»:**

> «SHA-256 produce 256 bits. En hexadecimal cada carácter representa 4 bits: 256 entre 4 da 64. Es el
> mismo número escrito en base 16; en decimal tendría hasta 78 cifras. Hay 2 elevado a 256 huellas
> posibles: encontrar dos archivos con la misma es, en la práctica, imposible.»

## 4. Las 5 etapas selladas en Polygon Amoy, cada una con su link a PolygonScan

En la línea de tiempo, haz clic en **Ver en PolygonScan** de la etapa 2.

> «En PolygonScan, el campo _Input Data_ es exactamente el hash del registro de la etapa: `0x83a9…`. El
> _From_ es la wallet de la empresa. Cualquiera puede comprobarlo sin confiar en nosotros.»

## 5. Cada sello muestra `hash_anterior` y coincide con el de la etapa previa

En la línea de tiempo, señala la franja verde de cada etapa:

> «La etapa 1 muestra _Hash anterior 0000…0000 · inicio de la cadena_. La etapa 2 dice _e943…4535 = hash
> de la etapa 1_, y así hasta la 5. Si no coincidiera, la franja saldría en rojo.»

En el panel (`LT-26-0007` → etapa 2) se ven `hash_anterior` y el hash del registro completos.

## 6. No se puede sellar la etapa N sin la N−1, ni editar una etapa sellada

Panel → `LT-26-0008`:

1. Abre la **etapa 5** desde los pasos de arriba → «Primero sella la etapa anterior.»
2. Vuelve a la **etapa 4** (borrador): el botón **Sellar etapa** está deshabilitado y dice «Para sellar
   falta: Análisis de cadmio».
3. Abre la **etapa 1** (sellada): todo está en solo lectura, sin formulario.

> «Además la API rechaza con un 409 cualquier cambio a una etapa sellada, y el sellado se hace con una
> condición: aunque se haga doble clic, solo sale una transacción.»

## 7. El QR abre la vista pública con la línea de tiempo completa

Panel → **Códigos QR** → `LT-26-0007`. Escanéalo con el celular.

> «El QR abre el pasaporte del lote; con _Ver recorrido del lote_ se llega a la línea de tiempo.»

## 8. «Verificar documento»: el original da OK y uno modificado da «no coincide»

En `/lote/LT-26-0007/recorrido`:

1. Descarga la **Ficha de fermentación** desde la etapa 2.
2. Pulsa **Verificar documento** y sube ese archivo → «Coincide con «Ficha de fermentación» (etapa 2:
   Fermentación), sellado en blockchain.»
3. Sube una copia modificada → «No coincide con ningún documento sellado de este lote.»

El PDF se abre en otra pestaña: guárdalo (Ctrl+S) como `ficha.pdf` en Descargas. Para preparar la
copia modificada (cambia un solo byte), en PowerShell, antes de la demo:

```powershell
cd $HOME\Downloads
$b = [IO.File]::ReadAllBytes("$PWD\ficha.pdf"); $b[200] = 88
[IO.File]::WriteAllBytes("$PWD\ficha-modificada.pdf", $b)
```

> «El archivo no se guarda: el servidor solo calcula su huella y la busca entre los sellados. Un byte
> distinto da otra huella.»

## 9. «Verificar cadena»: todo en verde; cambiar un dato en la BD a mano marca esa etapa y las siguientes en rojo

1. Muestra la verificación en JSON: `/api/lotes/LT-26-0007/verificar` → `"estado": "verificado"` en las
   5 etapas.
2. En el **SQL Editor** de Supabase, cambia la masa fermentada de la etapa 2:

   ```sql
   update etapas
   set datos = jsonb_set(datos, '{kg_masa}', '3500')
   where orden = 2 and lote_id = (select id from lotes where codigo = 'LT-26-0007');
   ```

3. Recarga `/lote/LT-26-0007/recorrido`: la etapa 2 sale **Alterado** («Los datos cambiaron después del
   sellado.») y la 3, la 4 y la 5 **Cadena rota** («La cadena se rompió en la etapa 2.»). El pasaporte
   (`/lote/LT-26-0007`) muestra el sello rojo y la explicación.

   > «Nadie tocó la blockchain: el sistema recalculó el hash con el dato nuevo y ya no es el sellado.»

4. **Devuélvelo** a como estaba, y vuelve a verde:

   ```sql
   update etapas
   set datos = jsonb_set(datos, '{kg_masa}', '3000')
   where orden = 2 and lote_id = (select id from lotes where codigo = 'LT-26-0007');
   ```

   > «Con el dato original el hash vuelve a coincidir: es determinista.»

Si no quieres tocar la base en vivo, muestra los dos lotes ya alterados:

- `LT-26-0010`: la humedad de calidad pasó de 7 % a 6.2 % → etapa 4 alterada, etapa 5 cadena rota.
- `LT-26-0009`: se reemplazó el PDF de la ficha de fermentación → etapa 2 alterada por documento
  (marcado en rojo), etapas 3 a 5 cadena rota.

---

## Preguntas probables

**¿Por qué no un smart contract?**
La especificación lo deja como opcional. El encadenado ya está protegido porque `hash_anterior` va
dentro del hash que se sella: para cambiar una etapa habría que volver a sellar todas las siguientes, y
esas transacciones nuevas quedan a la vista con su fecha.

**¿Qué se guarda en la blockchain?**
Solo el hash del registro de cada etapa (32 bytes). Los datos, los documentos y el JSON canónico están
en la base de datos y en el almacenamiento.

**¿Por qué las etapas no se pueden corregir?**
Porque una corrección silenciosa es justo lo que el sistema debe impedir. Mientras es borrador se puede
cambiar todo; al sellarla, queda congelada.

**¿Y si falla la red al sellar?**
La etapa queda congelada con su hash y el botón **Reintentar sellado** reenvía el mismo hash. La
siguiente etapa no se puede sellar hasta que esta tenga su transacción.

**¿Por qué «registrado por» muestra un nombre y no un correo?**
El JSON sellado se puede mostrar en público; guardar el correo lo expondría. Se usa el nombre del perfil
del operador.

**¿Cuánto costó?**
Los 18 sellos de los 4 lotes de ejemplo costaron unos 0.04 POL en Amoy (red de pruebas, gratuita).
