export interface DdxGroupMember {
    diagnosis: string;
    probability_in_family: number;
    why_above_next?: string;
}
export interface DdxToSeparate {
    ask: string;
    favours: string;
    rate: string;
}
export interface DdxGroup {
    rank: number;
    family: string;
    family_probability: number;
    less_likely: boolean;
    diagnoses: DdxGroupMember[];
    why_family: string[];
    to_separate: DdxToSeparate[];
}
export declare function normalizeDdxGroups(raw: unknown): DdxGroup[];
