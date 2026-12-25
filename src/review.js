const actions = {
  tree: 'planting shade trees', garden: 'building rain gardens', greenroof: 'installing green roofs',
  canopy: 'installing solar parking canopies', paving: 'laying permeable paving', solar: 'installing rooftop solar panels',
}
const priorities = {
  cooling: 'cooling walking routes', energy: 'generating clean electricity', water: 'reducing storm runoff',
  biodiversity: 'supporting native wildlife', balanced: 'improving campus sustainability',
}

// Ground the model in the actual feasible interventions, never a raw user prompt or location.
export function reviewPrompt(strategy, goal) {
  const interventions = [...new Set(strategy.additions.map(a => actions[a.type]).filter(Boolean))]
  if (!interventions.length) return ''
  return `Our campus is ${interventions.join(' and ')}. Our goal is ${priorities[goal] || priorities.balanced}.\nHow will the university`
}

export function reviewQuestion(text) {
  const question = String(text ?? '').match(/\b(?:how|what|where|which|who|can|will|does|are|is|would|could)\b[^.!?\n]{12,275}\?/i)?.[0]
  if (!question || /[<>\d$]|https?:/i.test(question)) return ''
  return question
}

export const goals = [
  ['coolingF', 'cooling', 'Cool hot walkways and parking with shade trees. Reduce summer heat near buildings.'],
  ['energy', 'clean energy', 'Generate electricity using solar panels and renewable power. Reduce utility bills and carbon emissions.'],
  ['water', 'runoff capture', 'Prevent flooding after rainstorms. Retain stormwater runoff and protect campus from heavy rain.'],
  ['biodiversity', 'habitat', 'Plant native wildflowers and protect biodiversity, pollinators and wildlife habitat.'],
]

export function matchPlan(scores, plans) {
  const best = Math.max(...scores)
  if (!Number.isFinite(best) || best < 0.16) return 'No close match. Try describing one specific campus problem.'
  const [metric, label] = goals[scores.indexOf(best)]
  const ranked = plans.filter(p => p.deltaMetrics[metric] > 0).sort((a, b) => b.deltaMetrics[metric] - a.deltaMetrics[metric])
  if (!ranked.length) return `MiniLM matched ${label}. None of these options improves that measure. Try increasing the budget.`
  const leaders = ranked.filter(p => p.deltaMetrics[metric] === ranked[0].deltaMetrics[metric])
  return `MiniLM matched ${label}. ${leaders.map(p => p.name).join(' and ')} ${leaders.length > 1 ? 'tie for' : 'has'} the highest modeled gain.`
}

export function createReviewer(makeWorker = () => new Worker(new URL('./advisor.worker.js', import.meta.url), { type: 'module' })) {
  let worker, timer
  function stop() {
    clearTimeout(timer)
    worker?.terminate()
    worker = null
  }

  function ask(prompt, update) {
    try {
      worker ??= makeWorker()
      const active = worker
      const matching = Array.isArray(prompt)
      const model = matching ? 'MiniLM' : 'SmolLM2'
      const fail = () => {
        if (worker !== active) return
        stop()
        update('Could not load local AI. Check your connection or available memory and retry. Your plans are still available.', true)
      }
      active.onerror = fail
      active.onmessage = ({ data }) => {
        if (worker !== active) return
        if (data.error) return fail()
        if (data.generating) return update(matching ? 'Reading your goal…' : 'Writing a review question on this device…')
        if (Number.isFinite(data.progress)) return update(`Loading ${model} · ${data.progress}%`)
        clearTimeout(timer)
        if (data.scores) return update(data.scores, true)
        const question = reviewQuestion(data.text)
        update(question ? `AI discussion draft · ${question}` : 'No clear question generated. Try another plan.', true)
      }
      timer = setTimeout(fail, 240000)
      update(`Loading ${model} on this device…`)
      active.postMessage(prompt)
    } catch {
      stop()
      update('Local AI is unavailable in this browser. You can still preview and apply plans.', true)
    }
  }
  return { ask, stop }
}
