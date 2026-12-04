/**
 * De stylingvraag, gedeeld door alle frontends: plain CSS of Tailwind (altijd de laatste versie).
 */
export const STYLING = {
    tailwind: { label: 'Tailwind CSS (laatste versie)', description: 'utility-classes, geen eigen CSS-bestanden nodig' },
    css: { label: 'Plain CSS', description: 'gewone CSS-bestanden, geen extra pakketten' }
}

export const STYLING_QUESTION = 'Plain CSS of Tailwind?'

/** Stelt de stylingvraag en geeft 'tailwind' of 'css' terug. */
export const askStyling = prompts =>
    prompts.select({
        message: STYLING_QUESTION,
        choices: Object.entries(STYLING).map(([value, item]) => ({
            name: item.label,
            value,
            description: item.description
        }))
    })

/** De samenvattingsregel van de gekozen styling. */
export const stylingLine = answers => `Styling: ${STYLING[answers.styling].label}`
