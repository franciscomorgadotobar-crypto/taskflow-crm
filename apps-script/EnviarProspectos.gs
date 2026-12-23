/**
 * Envía los prospectos de esta planilla a TaskFlow CRM cada 10 minutos.
 * Solo lee la planilla: no cambia nada en ella y puede seguir privada.
 *
 * Instalación (una sola vez): elige la función crmInstalar arriba y presiona
 * Ejecutar. Google pedirá que autorices el script.
 */
const CRM_URL = 'https://egglrpexexcodsreumnz.supabase.co/functions/v1/lead-sheet-sync';
// La llave solo permite enviar prospectos; no permite leer el CRM.
const CRM_LLAVE = 'PEGA_AQUI_LA_LLAVE';
const CRM_HOJA_PROSPECTOS = 'General';
const CRM_HOJA_GESTION = 'Gestión';

function crmInstalar() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'crmEnviarProspectos')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('crmEnviarProspectos').timeBased().everyMinutes(10).create();
  crmEnviarProspectos();
}

function crmEnviarProspectos() {
  const respuesta = UrlFetchApp.fetch(CRM_URL, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      llave: CRM_LLAVE,
      filas: crmLeerHoja_(CRM_HOJA_PROSPECTOS, true),
      gestion: crmLeerHoja_(CRM_HOJA_GESTION, false)
    }),
    muteHttpExceptions: true
  });
  const texto = respuesta.getContentText();
  if (respuesta.getResponseCode() !== 200) {
    throw new Error('El CRM respondió ' + respuesta.getResponseCode() + ': ' + texto);
  }
  console.log(texto);
}

function crmLeerHoja_(nombre, obligatoria) {
  const hoja = SpreadsheetApp.getActive().getSheets().find((h) => h.getName().trim() === nombre);
  if (!hoja) {
    if (obligatoria) throw new Error('No existe la hoja "' + nombre + '"');
    return [];
  }
  return hoja.getDataRange().getDisplayValues().filter((fila) => fila.some((celda) => celda !== ''));
}
