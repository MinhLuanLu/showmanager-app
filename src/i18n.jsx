import { createContext, useContext, useState } from 'react';

// English text is the key. Missing Danish entries fall back to English.
const DA = {
  'Dashboard': 'Oversigt', 'Exhibitors': 'Udstillere', 'Exhibitor': 'Udstiller', 'Animals': 'Dyr', 'Animal': 'Dyr',
  'Catalogue': 'Katalog', 'Judges': 'Dommere', 'Judge': 'Dommer', 'Results': 'Resultater', 'Reports & printing': 'Rapporter & udskrift',
  'Show setup': 'Udstillingsopsætning', 'Reference data': 'Stamdata', 'Groups': 'Grupper', 'Group': 'Gruppe', 'Breeds': 'Racer',
  'Breed': 'Race', 'Colours': 'Farver', 'Colour': 'Farve', 'Variants': 'Varianter', 'Variant': 'Variant', 'Clubs': 'Foreninger', 'Club': 'Forening',
  'Search…': 'Søg…', 'Save': 'Gem', 'Saved': 'Gemt', 'Cancel': 'Annuller', 'Delete': 'Slet', 'Add': 'Tilføj', 'Edit': 'Rediger', 'Close': 'Luk',
  'New exhibitor': 'Ny udstiller', 'No.': 'Nr.', 'Name': 'Navn', 'First name': 'Fornavn', 'Last name': 'Efternavn', 'Address': 'Adresse',
  'Postcode': 'Postnr.', 'City': 'By', 'Country': 'Land', 'Phone': 'Telefon', 'Email': 'E-mail', 'Class': 'Klasse', 'Senior': 'Senior', 'Junior': 'Junior',
  'Catalogues': 'Kataloger', 'Post catalogue': 'Send katalog med post', 'Boxes': 'Kasser', 'Transport': 'Transport',
  'Transport out': 'Transport ud', 'Transport back': 'Transport hjem', 'Extra fee / discount': 'Tillæg / rabat', 'Paid': 'Betalt', 'Due': 'At betale',
  'Balance': 'Restbeløb', 'Vaccination received': 'Vaccinationsattest modtaget', 'Vaccination': 'Vaccination', 'Cash card sent': 'Kassekort sendt',
  'Notes': 'Noter', 'Sex': 'Køn', 'Male': 'Han', 'Female': 'Hun', 'Young': 'Ung', 'Old': 'Gammel', 'Own breed': 'Eget opdræt', 'Collection': 'Kollektion',
  'Ring no.': 'Ringnr.', 'Price': 'Pris', 'For sale': 'Til salg', 'Note': 'Bemærkning', 'Points': 'Point', 'Prize 1': 'Præmie 1', 'Prize 2': 'Præmie 2',
  'Certificate': 'Certifikat', 'Winner': 'Vinder', 'Group winner': 'Gruppevinder', 'Catalogue no.': 'Katalognr.', 'Count': 'Antal',
  'Add animals': 'Tilføj dyr', 'Fees': 'Gebyrer', 'Entry fee': 'Udstillergebyr', 'Animals (senior)': 'Dyr (senior)', 'Animals (junior)': 'Dyr (junior)',
  'Postage': 'Porto', 'Collections': 'Kollektioner', 'Adjustment': 'Justering', 'Total': 'I alt', 'Mark as paid': 'Marker som betalt',
  'Delete this exhibitor and all their animals?': 'Slet denne udstiller og alle dyrene?', 'Delete this animal?': 'Slet dette dyr?',
  'Generate catalogue numbers': 'Generér katalognumre', 'Start number': 'Startnummer', 'Order within same colour/sex': 'Rækkefølge inden for samme farve/køn',
  'By exhibitor': 'Efter udstiller', 'Random': 'Tilfældig', 'Generate': 'Generér', 'Clear numbers': 'Nulstil numre',
  'Animals without catalogue number': 'Dyr uden katalognummer', 'Breeds in catalogue': 'Racer i kataloget', 'From': 'Fra', 'To': 'Til',
  'Judge assignments': 'Dommerfordeling', 'Assign': 'Tildel', 'Animals without a judge': 'Dyr uden dommer', 'All judges': 'Alle dommere',
  'Enter results': 'Indtast resultater', 'Import from Excel': 'Importér fra Excel', 'Download Excel template': 'Hent Excel-skabelon',
  'Settings': 'Indstillinger', 'Show name': 'Udstillingens navn', 'Dates': 'Datoer', 'Prices': 'Priser', 'Price per animal, senior': 'Pris pr. dyr, senior',
  'Price per animal, junior': 'Pris pr. dyr, junior', 'Price per catalogue': 'Pris pr. katalog', 'Price per collection': 'Pris pr. kollektion',
  'Young animal year': 'Årgang for ungdyr', 'Texts': 'Tekster', 'Cash card text': 'Kassekorttekst', 'Payment info': 'Betalingsinfo',
  'Vaccination reminder text': 'Vaccinationspåmindelse', 'Email texts': 'E-mail-tekster', 'Subject': 'Emne', 'Text': 'Tekst',
  'Backup & new show': 'Backup & ny udstilling', 'Download backup': 'Download backup', 'Start a new show': 'Start ny udstilling',
  'Print': 'Udskriv', 'Back': 'Tilbage', 'Language': 'Sprog', 'Total animals': 'Dyr i alt', 'Unpaid': 'Ikke betalt',
  'Missing vaccination': 'Mangler vaccination', 'Outstanding': 'Udestående', 'Judged': 'Bedømt', 'Numbered': 'Nummereret',
  'Workflow': 'Arbejdsgang', 'All': 'Alle', 'None': 'Ingen', 'Show all colours': 'Vis alle farver', 'Total due': 'Samlet beløb',
  'Name 2 (second language)': 'Navn 2 (andet sprog)', 'Active': 'Aktiv', 'Judging note': 'Bedømmelsesnote', 'Colour range': 'Farveinterval',
  'Code': 'Kode', 'rows': 'rækker', 'Export to Excel': 'Eksportér til Excel', 'Type to search': 'Skriv for at søge',
  'Required': 'Påkrævet', 'Open': 'Åbn', 'No animals yet.': 'Ingen dyr endnu.', 'Nothing here yet.': 'Intet her endnu.',
};

const I18n = createContext({ t: (s) => s, lang: 'en', setLang: () => {} });

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try { return localStorage.getItem('lang') || 'en'; } catch { return 'en'; }
  });
  const setLang = (l) => { setLangState(l); try { localStorage.setItem('lang', l); } catch { /* ignore */ } };
  const t = (s) => (lang === 'da' && DA[s]) || s;
  return <I18n.Provider value={{ t, lang, setLang }}>{children}</I18n.Provider>;
}

export const useT = () => useContext(I18n);
