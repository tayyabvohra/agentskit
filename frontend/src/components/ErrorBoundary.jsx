import { Component } from 'react'
import { IconAlertTriangle } from '@tabler/icons-react'

const SHADOW = 'shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_14px_rgba(0,0,0,0.07)]'

// Agar kisi page ka code screen banate waqt toot jaye, to khali safed screen ki jagah
// yahan saaf likha hua error dikhta hai. Baaki app (sidebar waghera) chalti rehti hai.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null, info: '', copied: false }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('UI error:', error, info && info.componentStack)
    this.setState({ info: info && info.componentStack ? info.componentStack : '' })
  }

  // Doosra page kholne par (resetKey badalne par) error khud hat jata hai
  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null, info: '', copied: false })
    }
  }

  reset = () => {
    this.setState({ error: null, info: '', copied: false })
  }

  details = () => {
    const e = this.state.error
    const head = (e && e.name ? e.name : 'Error') + ': ' + (e && e.message ? e.message : String(e))
    const stack = String((e && e.stack) || '')
      .split('\n')
      .slice(1, 9)
      .join('\n')
    const where = String(this.state.info || '')
      .split('\n')
      .filter((l) => l.trim())
      .slice(0, 6)
      .join('\n')
    return [head, stack, where ? 'In:\n' + where : ''].filter(Boolean).join('\n\n')
  }

  copy = async () => {
    try {
      await navigator.clipboard.writeText(this.details())
      this.setState({ copied: true })
    } catch {
      this.setState({ copied: false })
    }
  }

  render() {
    if (!this.state.error) return this.props.children

    const e = this.state.error
    const message = e && e.message ? e.message : String(e)

    return (
      <div className="flex-1 h-screen min-w-0 overflow-y-auto bg-[#F2F8F6] px-8 py-10">
        <div className={'max-w-xl rounded-xl border border-[#D3E5DF] bg-white px-6 py-6 ' + SHADOW}>
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 shrink-0 rounded-full bg-[#FBE3BC] text-[#7A4A08] flex items-center justify-center">
              <IconAlertTriangle size={20} stroke={2} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-medium text-[#0B3B34]">Something went wrong on this page</h2>
              <p className="text-sm text-[#4C6B64] mt-1">
                The rest of the app still works. You can try again, or open another page.
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm text-red-900 bg-red-50 border border-red-300 rounded-lg px-3 py-2 break-words">
            {message}
          </p>

          <details className="mt-3">
            <summary className="text-sm text-[#0F766E] cursor-pointer select-none">Technical details</summary>
            <pre className="mt-2 text-xs text-[#2F4F49] bg-[#F2F8F6] border border-[#D3E5DF] rounded-lg p-3 overflow-x-auto whitespace-pre-wrap break-words">
              {this.details()}
            </pre>
          </details>

          <div className="flex flex-wrap gap-2 mt-5">
            <button
              onClick={this.reset}
              className="text-sm font-medium text-white bg-[#0F5E55] hover:bg-[#0B4F43] rounded-full px-5 py-2 transition"
            >
              Try again
            </button>
            <button
              onClick={this.copy}
              className="text-sm text-[#0F766E] border border-[#0F766E] bg-white hover:bg-[#E3F2EE] rounded-full px-4 py-2 transition"
            >
              {this.state.copied ? 'Copied' : 'Copy details'}
            </button>
          </div>
        </div>
      </div>
    )
  }
}