/** Two letters of a country as the phone's own flag */
export const flagOf = (code: string) => String.fromCodePoint(...[...code.toUpperCase()].map((l) => 0x1f1a5 + l.charCodeAt(0)));
