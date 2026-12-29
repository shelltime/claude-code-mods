// Reads a shell command line far enough to follow where its output goes: words
// and quotes, pipelines, groups, redirects, $(…), `…` and <(…). It is not a
// shell: what it can't read becomes a plain word.
export type Word = {
  // The word without its quotes.
  text: string
  // The variables whose value ends up in it: $NAME and ${NAME}, not ${#NAME}.
  variables: string[]
  // What runs inside it.
  scripts: Script[]
  // It has a { outside quotes, so the shell reads {a,b} as both.
  hasBraces?: boolean
}

export type Command = {
  words: Word[]
  // Its output goes to a file.
  isToFile: boolean
  // The files it reads its input from.
  inputs: string[]
  // ( … ) and { … }
  group?: Script
}

export type Pipeline = Command[]
export type Script = Pipeline[]

const KEYWORDS = /^(if|then|elif|else|fi|while|until|do|done|time|!|\{|\})$/

export function parseShell(source: string): Script {
  return new Reader(source).script('')
}

class Reader {
  private at = 0
  private heredocs: { end: string; isIndented: boolean }[] = []

  constructor(private readonly source: string) {}

  // Up to `closer`, which is read too.
  script(closer: '' | ')' | '`'): Script {
    const script: Script = []
    let pipeline: Pipeline = []
    let command: Command = { words: [], isToFile: false, inputs: [] }
    const endCommand = () => {
      if (command.words.length > 0 || command.inputs.length > 0 || command.group !== undefined) pipeline.push(command)
      command = { words: [], isToFile: false, inputs: [] }
    }
    const endPipeline = () => {
      endCommand()
      if (pipeline.length > 0) script.push(pipeline)
      pipeline = []
    }
    while (this.at < this.source.length) {
      const char = this.source.charAt(this.at)
      const rest = this.source.slice(this.at, this.at + 3)
      if (closer !== '' && char === closer) {
        this.at++
        break
      }
      if (char === ' ' || char === '\t' || char === '\r') this.at++
      else if (rest.startsWith('\\\n')) this.at += 2
      else if (char === '\n') {
        this.at++
        this.skipHeredocs()
        endPipeline()
      } else if (char === '#') {
        while (this.at < this.source.length && this.source.charAt(this.at) !== '\n') this.at++
      } else if (rest.startsWith('&&') || rest.startsWith('||') || rest.startsWith(';;')) {
        this.at += 2
        endPipeline()
      } else if (char === '|') {
        this.at += rest.startsWith('|&') ? 2 : 1
        endCommand()
      } else if (rest.startsWith('&>')) {
        this.at += rest === '&>>' ? 3 : 2
        this.word()
        command.isToFile = true
      } else if (char === ';' || char === '&') {
        this.at++
        endPipeline()
      } else if (char === '(' && command.words.length === 0) {
        this.at++
        command.group = this.script(')')
      } else if (char === ')') this.at++
      else if (/^\d?[<>]/.test(rest) && !/^[<>]\(/.test(rest)) this.redirect(command)
      else {
        const word = this.word()
        // `{ a; b; } | c` is read as its commands one by one: enough to tell
        // what each prints, and `c` then has no input of its own.
        if (command.words.length > 0 || !KEYWORDS.test(word.text)) command.words.push(word)
      }
    }
    endPipeline()
    return script
  }

  private redirect(command: Command) {
    const operator = /^(\d?)(<<<|<<-|<<|<&|<|>>|>\||>&|>)/.exec(this.source.slice(this.at, this.at + 4))
    if (operator === null) return
    const [all = '', from = '', kind = ''] = operator
    this.at += all.length
    const target = this.word()
    if (kind === '<<' || kind === '<<-') this.heredocs.push({ end: target.text, isIndented: kind === '<<-' })
    else if (kind === '<') command.inputs.push(target.text)
    // 2>file and 2>&1 leave the output where it goes; /dev/stdout is no file.
    else if (kind.startsWith('>') && kind !== '>&' && from !== '2') command.isToFile = !/^\/dev\/(stdout|stderr|tty)$/.test(target.text)
  }

  private skipHeredocs() {
    for (const { end, isIndented } of this.heredocs) {
      while (this.at < this.source.length) {
        const to = this.source.indexOf('\n', this.at)
        const line = this.source.slice(this.at, to < 0 ? undefined : to)
        this.at = to < 0 ? this.source.length : to + 1
        if ((isIndented ? line.replace(/^\t+/, '') : line) === end) break
      }
    }
    this.heredocs = []
  }

  private word(): Word {
    const word: Word = { text: '', variables: [], scripts: [] }
    while (/[ \t]/.test(this.source.charAt(this.at))) this.at++
    while (this.at < this.source.length) {
      const char = this.source.charAt(this.at)
      const next = this.source.charAt(this.at + 1)
      if ((char === '<' || char === '>') && next === '(') {
        this.at += 2
        word.scripts.push(this.script(')'))
      } else if (/[\s|&;()<>]/.test(char)) break
      else if (char === '\\') {
        if (next !== '\n') word.text += next
        this.at += 2
      } else if (char === "'") {
        const end = this.source.indexOf("'", this.at + 1)
        word.text += this.source.slice(this.at + 1, end < 0 ? undefined : end)
        this.at = end < 0 ? this.source.length : end + 1
      } else if (char === '"') {
        this.at++
        this.quoted(word)
      } else if (!this.expansion(word)) {
        if (char === '{') word.hasBraces = true
        this.take(word)
      }
    }
    // Always goes on, whatever stands here.
    return word
  }

  private quoted(word: Word) {
    while (this.at < this.source.length) {
      const char = this.source.charAt(this.at)
      if (char === '"') {
        this.at++
        return
      }
      if (char === '\\') {
        const next = this.source.charAt(this.at + 1)
        word.text += /["\\$`]/.test(next) ? next : next === '\n' ? '' : `\\${next}`
        this.at += 2
      } else this.expansion(word) || this.take(word)
    }
  }

  private take(word: Word) {
    word.text += this.source.charAt(this.at)
    this.at++
  }

  // $NAME, ${NAME…}, $(…), $((…)) and `…`; false when none starts here.
  private expansion(word: Word): boolean {
    const rest = this.source.slice(this.at, this.at + 256)
    if (rest.startsWith('`') || rest.startsWith('$(')) {
      this.at += rest.startsWith('`') ? 1 : 2
      word.scripts.push(this.script(rest.startsWith('`') ? '`' : ')'))
      return true
    }
    const plain = /^\$([A-Za-z_]\w*)/.exec(rest)
    // ${X:+set}, ${#X} and a piece of it, ${X:0:4}, don't show the value.
    const braced = /^\$\{([A-Za-z_]\w*)(?:[-:=?@,^/%#][^}]*)?\}/.exec(rest)
    const match = plain ?? braced
    if (match === null) return false
    if (!/^\$\{\w+(:?\+|:\d+:\d)/.test(match[0])) word.variables.push(match[1] ?? '')
    word.text += match[0]
    this.at += match[0].length
    return true
  }
}
