/**
 * Convocazioni AIA (Sinfonia4You) -> Google Calendar e DireStats.
 *
 * Esegui setup() una volta per autorizzare e installare il controllo automatico.
 * Imposta il fuso del progetto su Europe/Rome.
 */

var CONFIG = {
  QUERY: 'newer_than:14d Sinfonia4You ("relativi alla gara" OR "relativi all\'evento")',
  DURATA_GARA_ORE: 2,
  DURATA_EVENTO_DEFAULT_MIN: 90,
  PROMEMORIA_MIN: 24 * 60,
  FUSO_ORARIO: 'Europe/Rome',
  DIRESTATS_FUNCTION_URL: '%%DIRESTATS_FUNCTION_URL%%',
  DIRESTATS_TOKEN: '%%DIRESTATS_TOKEN%%'
};

function setup() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'processaDesignazioni') ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger('processaDesignazioni').timeBased().everyMinutes(5).create();
  processaDesignazioni();
}

function processaDesignazioni() {
  var props = PropertiesService.getScriptProperties();
  var fatti = JSON.parse(props.getProperty('fatti') || '[]');
  var calendar = CalendarApp.getDefaultCalendar();
  var threads = GmailApp.search(CONFIG.QUERY, 0, 100);
  var nuovi = [];

  threads.forEach(function (thread) {
    thread.getMessages().forEach(function (message) {
      if (fatti.indexOf(message.getId()) < 0) nuovi.push(message);
    });
  });
  nuovi.sort(function (a, b) { return a.getDate() - b.getDate(); });

  var inviati = 0;
  nuovi.forEach(function (message) {
    try {
      var event = parseMail(message);
      if (!event) {
        console.warn('Mail Sinfonia4You non riconosciuta; verificare il formato: ' + message.getSubject());
        return;
      }

      salva(calendar, event);
      if (event.chiave.indexOf('GARA|') === 0) inviaPartita(event);
      if (event.chiave.indexOf('EVENTO|') === 0) inviaImpegno(event);
      fatti.push(message.getId());
      inviati++;
    } catch (error) {
      console.error('Errore su "' + message.getSubject() + '": ' + error);
    }
  });
  props.setProperty('fatti', JSON.stringify(fatti.slice(-500)));
  console.log('Sinfonia4You: ' + threads.length + ' conversazioni trovate, ' +
    nuovi.length + ' messaggi da elaborare, ' + inviati + ' inviati a DireStats.');
}

function sincronizzaEventiGiaElaborati() {
  var synced = 0;
  var failed = 0;
  GmailApp.search(CONFIG.QUERY, 0, 100).forEach(function (thread) {
    thread.getMessages().forEach(function (message) {
      try {
        var event = parseMail(message);
        if (event && event.chiave.indexOf('EVENTO|') === 0) {
          inviaImpegno(event);
          synced++;
        }
      } catch (error) {
        failed++;
        console.error('Errore sincronizzazione evento "' + message.getSubject() + '": ' + error);
      }
    });
  });
  console.log('Eventi inviati a DireStats: ' + synced + '; errori: ' + failed);
}

function inviaPayload(payload) {
  var response = UrlFetchApp.fetch(CONFIG.DIRESTATS_FUNCTION_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-direstats-token': CONFIG.DIRESTATS_TOKEN },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  var status = response.getResponseCode();
  if (status < 200 || status >= 300) {
    throw new Error('Sincronizzazione DireStats fallita (' + status + '): ' + response.getContentText());
  }
}

function inviaPartita(event) {
  inviaPayload({
    chiave: event.chiave,
    data: Utilities.formatDate(event.inizio, CONFIG.FUSO_ORARIO, 'yyyy-MM-dd'),
    categoria: prendi(event.campi, /^Categoria$/i),
    gara: prendi(event.campi, /^Gara$/i),
    rimborso: prendi(event.campi, /^Rimborso/i),
    distanza: prendi(event.campi, /^Distanza/i),
    campi: event.campi
  });
}

function inviaImpegno(event) {
  var tipo = prendi(event.campi, /^Tipologia$/i) || 'Evento AIA';
  var struttura = prendi(event.campi, /^Struttura$/i);
  var provincia = prendi(event.campi, /^Provincia$/i);
  var nota = prendi(event.campi, /^Note$/i);
  var altriDettagli = [];
  if (struttura) altriDettagli.push('Struttura: ' + struttura);
  if (provincia) altriDettagli.push('Provincia: ' + provincia);
  if (nota) altriDettagli.push(nota);

  inviaPayload({
    chiave: event.chiave,
    data: Utilities.formatDate(event.inizio, CONFIG.FUSO_ORARIO, 'yyyy-MM-dd'),
    tipo: tipo,
    titolo: event.titolo,
    ora: Utilities.formatDate(event.inizio, CONFIG.FUSO_ORARIO, 'HH:mm'),
    oraFine: Utilities.formatDate(event.fine, CONFIG.FUSO_ORARIO, 'HH:mm'),
    luogo: event.luogo,
    note: altriDettagli.join('\n\n')
  });
}

/* ---------- Lettura mail ---------- */

function pulisci(text) {
  var entities = {
    nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>',
    agrave: 'à', egrave: 'è', eacute: 'é', igrave: 'ì',
    ograve: 'ò', ugrave: 'ù', euro: '€'
  };
  return text.replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, function (_, code) { return String.fromCharCode(+code); })
    .replace(/&([a-z]+);/gi, function (entity, name) {
      return entities[name.toLowerCase()] !== undefined ? entities[name.toLowerCase()] : entity;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function estraiCampi(html) {
  var cells = [];
  var match;
  var cellPattern = /<td[^>]*>((?:(?!<td|<\/td>)[\s\S])*)<\/td>/gi;
  while ((match = cellPattern.exec(html))) cells.push(pulisci(match[1]));

  var fields = [];
  for (var index = 0; index < cells.length - 1; index++) {
    var labelCell = cells[index];
    if (labelCell && labelCell.length < 60 && /:\s*$/.test(labelCell)) {
      var label = labelCell.replace(/\s*:\s*$/, '').trim();
      var value = cells[index + 1];
      if (/:\s*$/.test(value) && value.length < 60) {
        value = '';
      } else {
        index++;
      }
      fields.push([label, value]);
    }
  }
  return fields;
}

function prendi(fields, pattern) {
  for (var index = 0; index < fields.length; index++) {
    if (pattern.test(fields[index][0])) return fields[index][1];
  }
  return '';
}

function dataOra(text) {
  var match = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\D+(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return Utilities.parseDate(
    match[1] + '/' + match[2] + '/' + match[3] + ' ' + match[4] + ':' + match[5],
    CONFIG.FUSO_ORARIO,
    'd/M/yyyy H:mm'
  );
}

function parseMail(message) {
  var fields = estraiCampi(message.getBody());
  if (!fields.length) return null;

  var matchDate = prendi(fields, /^Data$/i);
  var matchTime = prendi(fields, /^Ora$/i);
  var eventStart = prendi(fields, /^Inizio$/i);

  if (matchDate && matchTime) {
    var dateParts = matchDate.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    var timeParts = matchTime.match(/(\d{1,2}):(\d{2})/);
    if (!dateParts || !timeParts) return null;
    var start = Utilities.parseDate(
      dateParts[1] + '/' + dateParts[2] + '/' + dateParts[3] + ' ' + timeParts[1] + ':' + timeParts[2],
      CONFIG.FUSO_ORARIO,
      'd/M/yyyy H:mm'
    );
    var number = prendi(fields, /^Numero Gara$/i);
    var category = prendi(fields, /^Categoria$/i);
    return {
      chiave: 'GARA|' + number + '|' + category,
      legacy: '[GARA ' + number + ' - ' + category + ']',
      titolo: (prendi(fields, /^Attivit/i) || 'Arbitro') + ': ' +
        prendi(fields, /^Gara$/i) + (category ? ' (' + category + ')' : ''),
      inizio: start,
      fine: new Date(start.getTime() + CONFIG.DURATA_GARA_ORE * 3600000),
      luogo: [
        prendi(fields, /^Campo$/i),
        prendi(fields, /^Indirizzo$/i),
        prendi(fields, /^Localit/i),
        prendi(fields, /^Provincia$/i)
      ].filter(String).join(', '),
      riepilogo: [
        prendi(fields, /^Rimborso/i) ? 'Rimborso totale: ' + prendi(fields, /^Rimborso/i) + ' €' : '',
        prendi(fields, /^Distanza/i) ? 'Distanza: ' + prendi(fields, /^Distanza/i) + ' km' : ''
      ].filter(String),
      campi: fields
    };
  }

  if (eventStart) {
    var startTime = dataOra(eventStart);
    if (!startTime) return null;
    var endTime = dataOra(prendi(fields, /^Fine$/i)) ||
      new Date(startTime.getTime() + CONFIG.DURATA_EVENTO_DEFAULT_MIN * 60000);
    var eventType = prendi(fields, /^Tipologia$/i) || 'Evento AIA';
    var description = prendi(fields, /^Descrizione$/i);
    return {
      chiave: 'EVENTO|' + eventType + '|' + description,
      legacy: null,
      titolo: eventType + (description ? ' - ' + description : ''),
      inizio: startTime,
      fine: endTime,
      luogo: [
        prendi(fields, /^Localit/i),
        prendi(fields, /^Comune$/i),
        prendi(fields, /^Provincia$/i)
      ].filter(String).join(', '),
      riepilogo: [],
      campi: fields
    };
  }
  return null;
}

/* ---------- Calendario ---------- */

function sigla(key) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, key)
    .map(function (byte) { return ('0' + (byte & 0xff).toString(16)).slice(-2); })
    .join('')
    .slice(0, 10);
}

function descrizione(event, id) {
  var lines = event.riepilogo.slice();
  if (lines.length) lines.push('');
  lines.push('--- Dettagli ---');
  event.campi.forEach(function (field) {
    if (field[1]) lines.push(field[0] + ': ' + field[1]);
  });
  lines.push('');
  lines.push('[ID:' + id + ']');
  return lines.join('\n');
}

function salva(calendar, event) {
  var id = sigla(event.chiave);
  var from = new Date();
  from.setDate(from.getDate() - 30);
  var to = new Date();
  to.setDate(to.getDate() + 365);

  var found = calendar.getEvents(from, to, { search: '[ID:' + id + ']' });
  if (!found.length && event.legacy) found = calendar.getEvents(from, to, { search: event.legacy });
  if (found.length) {
    var existing = found[0];
    existing.setTitle(event.titolo);
    existing.setTime(event.inizio, event.fine);
    existing.setLocation(event.luogo);
    existing.setDescription(descrizione(event, id));
  } else {
    if (event.fine < new Date()) return;
    var created = calendar.createEvent(event.titolo, event.inizio, event.fine, {
      location: event.luogo,
      description: descrizione(event, id)
    });
    created.addPopupReminder(CONFIG.PROMEMORIA_MIN);
  }
}
