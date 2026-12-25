// Bright enough to be read on any picture, with the dark outline from styles.css.
const COLORS = ["#ffb020", "#4cc2ff", "#5fd38a", "#ff7ab8", "#b9a0ff", "#b5e04a", "#ff8566", "#3fd6c6", "#9db8ff", "#f5dc3d"]

/** The same name always gets the same colour, in every picture. */
export function colorOf(label: string) {
  let hash = 166
  for (const char of label.toLowerCase()) hash = (hash * 37 + char.codePointAt(0)!) >>> 0
  return COLORS[hash % COLORS.length]
}
