/** Fixed identity color per wallet slot (theme tokens, so dark/light both work). Shared by the switcher and the Overall popup. */
export const SLOT_COLORS = [
    { bg: "var(--green-dim)", fg: "var(--green)" },
    { bg: "var(--blue-dim)", fg: "var(--blue)" },
    { bg: "var(--purple-dim)", fg: "var(--purple)" },
    { bg: "var(--gold-dim)", fg: "var(--gold)" },
];

export const walletColor = (index: number) => SLOT_COLORS[((index % SLOT_COLORS.length) + SLOT_COLORS.length) % SLOT_COLORS.length];

export const walletInitials = (label: string) => {
    const parts = label.split(/[\s_-]+/).filter(Boolean);
    return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "")).toUpperCase() || "W";
};
