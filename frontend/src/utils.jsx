// ---- Shared look: panel ke har field ka same teal style ----
export const inputClass =
  'w-full text-sm text-[#0B3B34] bg-white border border-[#B9D3CC] rounded-xl px-3.5 py-2.5 placeholder-[#6F8C85] transition focus:outline-none focus:border-[#0F766E] focus:ring-4 focus:ring-[#E3F2EE] disabled:bg-[#F2F8F6] disabled:text-[#8AA39C] disabled:cursor-not-allowed'

export const labelClass = 'block text-xs font-medium text-[#2F4F49] mb-1.5'

export const helpClass = 'text-xs text-[#4C6B64] mt-1.5'

// Safed card, teal border aur halka shadow
export const cardClass =
  'rounded-xl border border-[#D3E5DF] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_14px_rgba(0,0,0,0.07)]'

// ---- Form defaults ----
export const initialSource = {
  connectionType: 'UC Volume',
  sourcePath: '',
  uploadedFile: null,
  uploadedPath: '',
  storageAccount: '',
  containerBucket: '',
  region: '',
  authMethod: 'Access Key',
  secretValue: '',
  gcsBucket: '',
  gcsPath: '',
  fileFormat: 'CSV',
  hasHeader: true,
  delimiter: 'Comma (,)',
  dbType: 'PostgreSQL',
  dbHost: '',
  dbPort: '',
  dbName: '',
  dbUser: '',
  dbPassword: '',
  dbTableOrQuery: ''
}

export const initialDestination = {
  catalog: '',
  schema: '',
  tableName: '',
  writeMode: 'Overwrite',
  mergeKey: ''
}

// Har agent ka apna shuruati form. Har baar nayi copy milti hai, taake do agents ek object share na karein.
// Google Cloud: source pehle "Upload from PC", aur naye dataset ka region (user khud chunta hai) khali.
export const initialSourceFor = (tech) =>
  tech === 'gcp' ? { ...initialSource, connectionType: 'Upload from PC' } : { ...initialSource }

export const initialDestinationFor = (tech) =>
  tech === 'gcp' ? { ...initialDestination, region: '' } : { ...initialDestination }

// ---- Purane chat flow ke helpers (ab App.jsx use nahi karta, safe hain) ----
export const getQuestionType = (question) => {
  const q = question.toLowerCase()
  if (q.includes('source') || q.includes('csv') || q.includes('file') || q.includes('located') || q.includes('data come')) {
    return 'source'
  }
  if (q.includes('catalog') || q.includes('schema') || q.includes('table') || q.includes('named') || q.includes('destination') || q.includes('target')) {
    return 'destination'
  }
  return 'generic'
}

export const formatAnswer = (type, source, destination, genericAnswer) => {
  if (type === 'source') {
    const s = source
    if (s.connectionType === 'Upload from PC') {
      let f = 'Source: file already uploaded to UC Volume at ' + (s.uploadedPath || '(not uploaded yet)') + '. Format: ' + s.fileFormat + '.'
      if (s.fileFormat === 'CSV') {
        f += ' Header: ' + (s.hasHeader ? 'yes' : 'no') + ', Delimiter: ' + s.delimiter + '.'
      }
      return f
    }
    if (s.connectionType === 'External Database') {
      return 'Source: ' + s.dbType + ' database at ' + s.dbHost + ':' + s.dbPort + ', DB: ' + s.dbName + ', user: ' + s.dbUser + ', table/query: ' + s.dbTableOrQuery + '.'
    }
    let f = 'Connection: ' + s.connectionType + '.'
    if (s.connectionType !== 'UC Volume') {
      f += ' Storage/Bucket: ' + (s.storageAccount || s.containerBucket) + '.' + (s.region ? ' Region: ' + s.region + '.' : '') + ' Auth: ' + s.authMethod + '.'
    }
    f += ' Path: ' + s.sourcePath + '. Format: ' + s.fileFormat + '.'
    if (s.fileFormat === 'CSV') {
      f += ' Header: ' + (s.hasHeader ? 'yes' : 'no') + ', Delimiter: ' + s.delimiter + '.'
    }
    return f
  }

  if (type === 'destination') {
    const d = destination
    let f = 'Catalog: ' + (d.catalog || '(not set)') + ', Schema: ' + (d.schema || '(not set)') + ', Table: ' + (d.tableName || '(not set)') + ', Write mode: ' + d.writeMode + '.'
    if (d.writeMode === 'Merge/Upsert' && d.mergeKey) {
      f += ' Merge key: ' + d.mergeKey + '.'
    }
    return f
  }

  return genericAnswer
}