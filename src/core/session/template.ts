import { instrumentOf, markFor, type ForInstrument, type InstrumentId } from '../instrument'
import { hasTechnique } from '../technique/library'
import { isQuiz, modulesFor, moduleTitle, partsOf, type SessionModule } from './activities'

export type BlockSource =
  | { type: 'activity'; id: string; title: string }
  /** An empty list means anything at all */
  | { type: 'modules'; modules: SessionModule[] }

export interface Block {
  id: string
  source: BlockSource
  unit: 'minutes' | 'activities'
  amount: number
  /** Minutes for each activity other than songs; null for the usual time */
  minutesEach: number | null
  songPlays: number
  includeNew: boolean
  /** Parts of modules that are never chosen, such as "ear/pitch". What is left out is kept, so that later additions to the app are in. */
  skip?: string[]
}

/** How much each quality counts when choosing, from 0 (ignore) to MAX_WEIGHT */
export interface Weights {
  /** Things not practiced lately */
  recency: number
  /** Things that are not going well */
  weak: number
  /** Things that are going well */
  strong: number
  /** Things with a goal; missing in sessions from before there were goals */
  goal?: number
}
export const MAX_WEIGHT = 5

/** auto: the app decides. custom: the weights of the session. equal: everything has the same chance. */
export type Choosing = 'auto' | 'custom' | 'equal'

export interface SessionTemplate extends ForInstrument {
  id: string
  name: string
  blocks: Block[]
  weights: Weights
  /** Missing in older sessions, where the weights tell */
  choosing?: Choosing
  updatedAt: number
  /** Kept as a marker so that a later sync does not bring it back */
  deleted?: boolean
}

export const DEFAULT_WEIGHTS: Required<Weights> = { recency: 4, weak: 3, strong: 1, goal: 5 }

/** Sliders that were moved before there was a choice still count. */
export function choosingOf({ choosing, weights }: Pick<SessionTemplate, 'choosing' | 'weights'>): Choosing {
  const { recency, weak, strong } = DEFAULT_WEIGHTS
  return choosing ?? (weights.recency === recency && weights.weak === weak && weights.strong === strong ? 'auto' : 'custom')
}

export function weightsOf(template: Pick<SessionTemplate, 'choosing' | 'weights'>): Required<Weights> {
  switch (choosingOf(template)) {
    case 'auto': return DEFAULT_WEIGHTS
    case 'custom': return { ...DEFAULT_WEIGHTS, ...template.weights }
    case 'equal': return { recency: 0, weak: 0, strong: 0, goal: 0 }
  }
}
export const MAX_AMOUNT = 240

export const newBlock = (id: string, modules: SessionModule[] = [], amount = 15): Block => ({
  id, source: { type: 'modules', modules }, unit: 'minutes', amount, minutesEach: null, songPlays: 1, includeNew: false,
})

const starter = (id: string, name: string, blocks: [SessionModule[], number][], instrument: InstrumentId = 'guitar'): SessionTemplate => ({
  id: `${instrument === 'guitar' ? '' : `${instrument}-`}starter-${id}`, name, weights: DEFAULT_WEIGHTS, updatedAt: 0, ...markFor(instrument),
  blocks: blocks.map(([modules, amount], i) => {
    const quizzes = modulesFor(instrument).filter((m) => isQuiz(m.id)).map((m) => m.id)
    const own = modules.filter((m) => m !== 'technique' || hasTechnique(instrument))
    return newBlock(String(i + 1), modules.some(isQuiz) ? quizzes : own.length > 0 ? own : ['singing'], amount)
  }),
})
/** The ids never change, so an edited or deleted starter stays that way. */
const startersFor = (instrument: InstrumentId): readonly SessionTemplate[] => [
  starter('quiz', '10 minutes of quizzes', [[['ear', 'fretboard', 'theory'], 10]], instrument),
  starter('30', '30 minutes, a bit of everything', [
    [['ear', 'fretboard', 'theory'], 5], [['technique'], 10], [['song', 'lick'], 15],
  ], instrument),
  starter('60', '1 hour', [[['technique'], 15], [['improv'], 15], [['song'], 30]], instrument),
  starter('120', '2 hours', [
    [['technique'], 25], [['ear', 'fretboard', 'theory'], 15], [['lick'], 20], [['improv'], 20], [['song'], 40],
  ], instrument),
]
export const STARTERS = startersFor('guitar')

/** Saved templates replace starters with the same id. */
export function withStarters(all: readonly SessionTemplate[], instrument: InstrumentId = 'guitar'): SessionTemplate[] {
  const saved = all.filter((t) => instrumentOf(t) === instrument)
  const ready = startersFor(instrument)
  const ids = new Set(saved.map((t) => t.id))
  const own = saved.filter((t) => !t.deleted && !ready.some((s) => s.id === t.id)).sort((a, b) => a.name.localeCompare(b.name))
  const starters = ready.map((s) => (ids.has(s.id) ? saved.find((t) => t.id === s.id)! : s)).filter((t) => !t.deleted)
  return [...starters, ...own]
}

/** The modules a block chooses from; none if it asks for one activity */
export const modulesOf = ({ source }: Block, instrument: InstrumentId = 'guitar'): SessionModule[] =>
  (source.type === 'activity' ? [] : source.modules.length > 0 ? source.modules : modulesFor(instrument).map((m) => m.id))

/** Left out of the modules that the block chooses from */
export const skippedParts = (block: Block, instrument?: InstrumentId) => modulesOf(block, instrument).flatMap((m) => partsOf(m, instrument)).filter((p) => block.skip?.includes(p.id))

/** Whether a module has nothing left to choose from in this block */
const isEmptied = (block: Block, module: SessionModule, instrument: InstrumentId) => {
  const parts = partsOf(module, instrument)
  return parts.length > 0 && parts.every((p) => block.skip?.includes(p.id))
}

export function describeBlock(block: Block, instrument: InstrumentId = 'guitar'): string {
  const { source, amount } = block
  const what = source.type === 'activity' ? source.title
    : source.modules.length === 0 || source.modules.length === modulesFor(instrument).length ? 'Anything'
      : source.modules.map(moduleTitle).join(', ')
  const isSong = source.type === 'activity' && source.id.startsWith('song/')
  const unit = block.unit === 'minutes' ? 'min' : isSong ? (amount === 1 ? 'play' : 'plays') : amount === 1 ? 'activity' : 'activities'
  const skipped = skippedParts(block, instrument)
  const without = skipped.length === 0 ? '' : skipped.length <= 2 ? ` without ${skipped.map((p) => p.title).join(' and ')}`
    : ` without ${skipped.length} kinds`
  return `${what}${without}: ${amount} ${unit}`
}

/** Throws a readable error if the template cannot be used. */
export function checkTemplate(template: SessionTemplate): void {
  if (!template.name.trim()) throw new Error('Enter a name')
  if (template.blocks.length === 0) throw new Error('Add at least one block.')
  for (const block of template.blocks) {
    const { amount } = block
    if (!Number.isInteger(amount) || amount < 1 || amount > MAX_AMOUNT) {
      throw new Error(`Each block needs a whole number from 1 to ${MAX_AMOUNT}.`)
    }
    if (block.source.type === 'modules' && modulesOf(block, instrumentOf(template)).every((m) => isEmptied(block, m, instrumentOf(template)))) {
      throw new Error('Each block needs something to choose from. Switch on at least one kind of activity.')
    }
  }
}
