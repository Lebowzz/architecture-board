/** Design patterns a component can be tagged with. Icons are drawn in a 20 x 20 box. */
export const patterns = [
  { id: 'adapter', name: 'Adapter', hint: 'Makes different systems look the same to the rest of the code', icon: 'M2 10h4M14 10h4M6 5h3v10H6zM11 5h3v10h-3zM9 8h2M9 12h2' },
  { id: 'facade', name: 'Facade', hint: 'One simple front for many parts behind it', icon: 'M3 3h5v14H3zM8 6h9M8 10h9M8 14h9' },
  { id: 'gateway', name: 'Gateway', hint: 'The only door to something: everything goes through here', icon: 'M3 17V9a7 7 0 0 1 14 0v8M8 17v-6h4v6' },
  { id: 'bff', name: 'Backend for frontend', hint: 'A back end made for one screen or app', icon: 'M2 4h16v8H2zM6 16h8M10 12v4' },
  { id: 'orchestrator', name: 'Orchestrator', hint: 'Runs the steps in order and calls the other parts', icon: 'M10 7V3M10 13v4M7 10H3M13 10h4M7 7h6v6H7z' },
  { id: 'pipeline', name: 'Pipeline', hint: 'Data passes through fixed steps, one after the other', icon: 'M2 7h4v6H2zM8 7h4v6H8zM14 7h4v6h-4zM6 10h2M12 10h2' },
  { id: 'policy', name: 'Policy check', hint: 'Decides whether something is allowed before it goes on', icon: 'M10 2l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8V5zM7 10l2 2 4-4' },
  { id: 'state', name: 'State machine', hint: 'Moves through fixed states, and only in allowed ways', icon: 'M2 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0M6 6c2-3 6-3 8 0M14 14c-2 3-6 3-8 0' },
  { id: 'strategy', name: 'Strategy', hint: 'Picks one of several ways to do the same thing', icon: 'M2 10h5M7 10l5-6h5M7 10h10M7 10l5 6h5' },
  { id: 'factory', name: 'Factory', hint: 'Decides which object to make, and makes it', icon: 'M2 17V8l5 3V8l5 3V3h5v14z' },
  { id: 'repository', name: 'Repository', hint: 'Hides how and where records are stored', icon: 'M3 5c0-3 14-3 14 0v10c0 3-14 3-14 0zM3 5c0 3 14 3 14 0' },
  { id: 'cache', name: 'Cache', hint: 'Keeps a copy so the slow source is asked less often', icon: 'M11 2L4 11h5l-1 7 7-9h-5z' },
  { id: 'pubsub', name: 'Publish and subscribe', hint: 'Sends out a message without knowing who listens', icon: 'M8 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0M5 5c-3 3-3 7 0 10M15 5c3 3 3 7 0 10' },
  { id: 'worker', name: 'Queue worker', hint: 'Takes waiting work one piece at a time', icon: 'M2 6h3v8H2zM7 6h3v8H7zM12 10h6M15 7l3 3-3 3' },
  { id: 'scheduled', name: 'Scheduled job', hint: 'Starts by the clock, not because someone asked', icon: 'M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M10 6v4l3 2' },
  { id: 'retry', name: 'Retry or circuit breaker', hint: 'Copes when another system fails or is slow', icon: 'M16 7a7 7 0 1 0 1 5M17 3v5h-5' },
]
export const patternOf = (id?: string) => patterns.find((p) => p.id === id)
export const PatternIcon = ({ id }: { id: string }) => <svg className="paticon" viewBox="0 0 20 20" aria-hidden="true"><path d={patternOf(id)?.icon} /></svg>
