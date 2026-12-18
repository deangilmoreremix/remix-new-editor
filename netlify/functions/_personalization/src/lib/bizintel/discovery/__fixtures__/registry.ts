// Hand-written fixtures in the documented response shapes. They are NOT recordings of live calls.
export const WD_SEARCH = { search: [{ id: 'Q95', label: 'Google', description: 'American technology company' }, { id: 'bad', label: 'x' }] }
export const WD_ENTITY = { entities: { Q95: {
  labels: { en: { value: 'Google' } }, descriptions: { en: { value: 'American technology company' } },
  claims: {
    P856: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: 'https://about.google/' } } }],
    P571: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: { time: '+1998-09-04T00:00:00Z' } } } }],
    P1128: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: { amount: '+156500' } } } }],
    P1278: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: '5493006MHB84DD0ZWV18' } } }],
    P5531: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: '1652044' } } }],
    P452: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: { id: 'Q11661' } } } }, { rank: 'deprecated', mainsnak: { snaktype: 'value', datavalue: { value: { id: 'Q1' } } } }],
  } } } }
export const GLEIF_FUZZY = { data: [{ type: 'fuzzycompletions', attributes: { value: 'GOOGLE LLC' }, relationships: { 'lei-records': { data: { type: 'lei-records', id: '5493006MHB84DD0ZWV18' } } } }, { attributes: { value: 'no rel' } }] }
export const GLEIF_RECORD = { data: { id: '5493006MHB84DD0ZWV18', attributes: {
  entity: { legalName: { name: 'GOOGLE LLC' }, status: 'ACTIVE', jurisdiction: 'US-DE', category: 'GENERAL', legalForm: { id: 'XTIQ' }, legalAddress: { addressLines: ['1600 Amphitheatre Parkway'], city: 'Mountain View', region: 'US-CA', country: 'US', postalCode: '94043' } },
  registration: { status: 'ISSUED', initialRegistrationDate: '2012-06-06T00:00:00Z', nextRenewalDate: '2026-06-01T00:00:00Z' } } } }
export const EDGAR = { cik: '1652044', name: 'Alphabet Inc.', sic: '7370', sicDescription: 'Services-Computer Programming', tickers: ['GOOGL', 'GOOG'], exchanges: ['Nasdaq'], stateOfIncorporation: 'DE', fiscalYearEnd: '1231', entityType: 'operating',
  addresses: { business: { street1: '1600 Amphitheatre Parkway', city: 'Mountain View', stateOrCountry: 'CA', zipCode: '94043' } },
  filings: { recent: { form: ['10-K', '8-K'], filingDate: ['2025-02-05', '2025-01-30'], accessionNumber: ['0001652044-25-000014', '0001652044-25-000010'] } } }

