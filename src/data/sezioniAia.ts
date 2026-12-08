export const sezioniAia = {
  Abruzzo: ['Avezzano', 'Chieti', 'Lanciano', "L'Aquila", 'Pescara', 'Sulmona', 'Teramo', 'Vasto'],
  Basilicata: ['Matera', 'Moliterno', 'Policoro', 'Potenza', 'Venosa'],
  Calabria: ['Catanzaro', 'Cosenza', 'Crotone', 'Lamezia Terme', 'Locri', 'Paola', 'Reggio Calabria', 'Rossano', 'Soverato', 'Taurianova', 'Vibo Valentia'],
  Campania: ['Agropoli', 'Ariano Irpino', 'Avellino', 'Battipaglia', 'Benevento', 'Caserta', 'Castellammare di Stabia', 'Ercolano', 'Frattamaggiore', 'Napoli', 'Nocera Inferiore', 'Nola', 'Sala Consilina', 'Salerno', 'Sapri', 'Torre Annunziata', 'Torre del Greco'],
  'CPA Bolzano': ['Bolzano', 'Merano'],
  'CPA Trento': ['Arco Riva', 'Rovereto', 'Trento'],
  'Emilia Romagna': ['Bologna', 'Cesena', 'Faenza', 'Ferrara', 'Finale Emilia', 'Forlì', 'Imola', 'Lugo di Romagna', 'Modena', 'Parma', 'Piacenza', 'Ravenna', 'Reggio Emilia', 'Rimini'],
  'Friuli Venezia Giulia': ["Basso Friuli", "Gradisca d'Isonzo", 'Maniago', 'Pordenone', 'Tolmezzo', 'Trieste', 'Udine'],
  Lazio: ['Albano Laziale', 'Aprilia', 'Cassino', 'Ciampino', 'Civitavecchia', 'Formia', 'Frosinone', 'Latina', 'Ostia Lido', 'Rieti', 'Roma 1', 'Roma 2', 'Tivoli', 'Viterbo'],
  Liguria: ['Albenga', 'Chiavari', 'Genova', 'Imperia', 'La Spezia', 'Novi Ligure', 'Savona'],
  Lombardia: ['Abbiategrasso', 'Bergamo', 'Brescia', 'Busto Arsizio', 'Chiari', 'Cinisello Balsamo', 'Como', 'Crema', 'Cremona', 'Gallarate', 'Lecco', 'Legnano', 'Lodi', 'Lomellina', 'Lovere', 'Mantova', 'Milano', 'Monza', 'Pavia', 'Saronno', 'Seregno', 'Sondrio', 'Treviglio', 'Varese', 'Voghera'],
  Marche: ['Ancona', 'Ascoli Piceno', 'Fermo', 'Jesi', 'Macerata', 'Pesaro', 'San Benedetto del Tronto'],
  Molise: ['Campobasso', 'Isernia', 'Termoli'],
  "Piemonte Valle d'Aosta": ['Alba - Bra', 'Alessandria', 'Aosta', 'Asti', 'Biella', 'Casale Monferrato', 'Chivasso', 'Collegno', 'Cuneo', 'Ivrea', 'Nichelino', 'Novara', 'Pinerolo', 'Torino', 'Vco', 'Vercelli'],
  Puglia: ['Bari', 'Barletta', 'Brindisi', 'Casarano', 'Foggia', 'Lecce', 'Molfetta', 'Taranto'],
  Sardegna: ['Alghero', 'Cagliari', 'Carbonia', 'Nuoro', 'Olbia', 'Oristano', 'Ozieri', 'Sassari', 'Tortolì'],
  Sicilia: ['Acireale', 'Agrigento', 'Barcellona Pozzo di Gotto', 'Caltanissetta', 'Catania', 'Enna', 'Marsala', 'Messina', 'Palermo', 'Ragusa', 'Siracusa', 'Trapani'],
  Toscana: ['Arezzo', 'Carrara', 'Empoli', 'Firenze', 'Grosseto', 'Livorno', 'Lucca', 'Piombino', 'Pisa', 'Pistoia', 'Pontedera', 'Prato', 'Siena', 'Valdarno', 'Viareggio'],
  Umbria: ['Città di Castello', 'Foligno', 'Gubbio', 'Orvieto', 'Perugia', 'Terni'],
  Veneto: ['Bassano del Grappa', 'Belluno', 'Castelfranco Veneto', 'Chioggia', 'Conegliano', 'Este', 'Legnago', 'Mestre', 'Padova', 'Portogruaro', 'Rovigo', 'San Donà di Piave', 'Schio', 'Treviso', 'Venezia', 'Verona', 'Vicenza']
} as const satisfies Record<string, readonly string[]>;

export type RegioneAia = keyof typeof sezioniAia;

export function isRegioneAia(value: unknown): value is RegioneAia {
  return typeof value === 'string' && Object.hasOwn(sezioniAia, value);
}

export function isSezioneAia(regione: RegioneAia, sezione: unknown): sezione is string {
  return typeof sezione === 'string' && (sezioniAia[regione] as readonly string[]).includes(sezione);
}
