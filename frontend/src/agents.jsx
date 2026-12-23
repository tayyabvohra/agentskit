import { IconBrandDatabricks, IconBrandGoogle } from '@tabler/icons-react'

// Har agent ki pehchan aur uske apne lafz ek jagah. Naya agent (Azure, AWS) yahan ek entry se judega.
// id wahi hai jo backend ke raaste mein hai: /agents/<id>

const DATABRICKS_SOURCES = [
  { id: 'UC Volume', title: 'UC Volume', text: 'A file already in Databricks', loadable: true },
  { id: 'Upload from PC', title: 'Upload from PC', text: 'Pick a file from this computer', loadable: true },
  { id: 'ADLS Gen2', title: 'Azure ADLS Gen2', text: 'Azure storage account', loadable: false },
  { id: 'S3', title: 'Amazon S3', text: 'AWS bucket', loadable: false },
  { id: 'GCS', title: 'Google Cloud Storage', text: 'GCP bucket', loadable: false },
  { id: 'External Database', title: 'Database', text: 'PostgreSQL, MySQL and more', loadable: false }
]

const GCP_SOURCES = [
  { id: 'Upload from PC', title: 'Upload from PC', text: 'Pick a file from this computer', loadable: true },
  { id: 'Google Cloud Storage', title: 'Google Cloud Storage', text: 'A file already in a bucket', loadable: true }
]

export const AGENTS = [
  {
    id: 'databricks',
    name: 'Databricks',
    agentName: 'Databricks Agent',
    blurb: 'Load files into Delta tables, and check data quality, metadata and governance.',
    Icon: IconBrandDatabricks,
    taskPlaceholder: 'Describe your Databricks task...',
    welcome: 'Describe a Databricks task below, like loading a file into a table.',
    sourceTypes: DATABRICKS_SOURCES,
    catalogLabel: 'Catalog',
    schemaLabel: 'Schema'
  },
  {
    id: 'gcp',
    name: 'Google Cloud',
    agentName: 'GCP Agent',
    blurb: 'Load files into BigQuery tables, and check data quality, metadata and governance.',
    Icon: IconBrandGoogle,
    taskPlaceholder: 'Describe your Google Cloud task...',
    welcome: 'Describe a Google Cloud task below, like loading a file into a BigQuery table.',
    sourceTypes: GCP_SOURCES,
    catalogLabel: 'Project',
    schemaLabel: 'Dataset'
  }
]

export const DEFAULT_AGENT = 'databricks'

// Id se agent. Anjaan id ho to Databricks (taake screen kabhi khali na ho).
export const getAgent = (id) => AGENTS.find((a) => a.id === id) || AGENTS[0]

// BigQuery dataset ke region. value wahi hai jo Google ko jata hai (US aur EU bade haroof, baqi chhote).
// Naya dataset banate waqt user chunta hai, banne ke baad region badla nahi ja sakta.
export const GCP_REGIONS = [
  { value: 'me-central2', label: 'Dammam, Saudi Arabia' },
  { value: 'me-central1', label: 'Doha, Qatar' },
  { value: 'US', label: 'United States (multi-region)' },
  { value: 'EU', label: 'European Union (multi-region)' },
  { value: 'europe-west3', label: 'Frankfurt, Germany' },
  { value: 'europe-west2', label: 'London, United Kingdom' },
  { value: 'asia-south1', label: 'Mumbai, India' },
  { value: 'asia-southeast1', label: 'Singapore' },
  { value: 'asia-northeast1', label: 'Tokyo, Japan' },
  { value: 'australia-southeast1', label: 'Sydney, Australia' }
]

export const DEFAULT_REGION = 'US'

// Region ka insani naam, jaise "Dammam, Saudi Arabia (me-central2)". Anjaan value jaisi hai waisi.
export const regionLabel = (value) => {
  const found = GCP_REGIONS.find((r) => r.value === value)
  if (!found) return value || ''
  return found.value === 'US' || found.value === 'EU' ? found.label : found.label + ' (' + found.value + ')'
}