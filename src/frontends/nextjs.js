/**
 * Next.js als frontend. Elke frontend is één object met:
 * - id, label, description: wat het keuzemenu toont
 * - dir: de map waarin hij in het project komt
 * - ask(): de extra vragen van deze frontend (na de frontendvraag)
 * Later komt hier steps() (wat er geïnstalleerd wordt) bij.
 */

/** De keuzes voor de styling. Tailwind is altijd de laatste versie (tailwindcss@latest bij de installatie). */
export const STYLING = {
    tailwind: { label: 'Tailwind CSS (laatste versie)', description: 'utility-classes, geen eigen CSS-bestanden nodig' },
    css: { label: 'Plain CSS', description: 'gewone CSS-bestanden, geen extra pakketten' }
}

export const nextjs = {
    id: 'nextjs',
    label: 'Next.js',
    description: 'React-framework met App Router',
    dir: 'frontend',

    async ask({ prompts }) {
        const styling = await prompts.select({
            message: 'Plain CSS of Tailwind?',
            choices: Object.entries(STYLING).map(([value, item]) => ({
                name: item.label,
                value,
                description: item.description
            }))
        })
        return { styling }
    },

    /** De regels voor de samenvatting na de vragen. */
    summary: answers => [`Styling: ${STYLING[answers.styling].label}`]
}
