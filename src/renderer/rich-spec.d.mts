export function parseRichJson(source: string): Record<string, any>;
export function chartOption(source: string, kind?: string): Record<string, any>;
export type CalculatorInput = {id:string; label?:string; min:number; max:number; value:number; step?:number; unit?:string};
export type CalculatorOutput = {label:string; expr:unknown; decimals?:number; unit?:string};
export function calculatorSpec(source: string): {title?:string; accent?:string; presentation?:string; inputs:CalculatorInput[]; outputs:CalculatorOutput[]};
export function evaluateExpression(expr: unknown, values: Record<string, number>, depth?:number): number;
