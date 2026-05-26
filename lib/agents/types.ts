export type AgentKey = 'vc' | 'cto' | 'customer' | 'execution'

export type EvaluateInput = {
  idea: string
  weeklyUpdate: string
}

export type PriorOutput = {
  key: AgentKey
  label: string
  text: string
}
