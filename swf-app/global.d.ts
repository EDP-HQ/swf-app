/**
 * Next.js 13 only declares CSS Modules (`*.module.css`).
 * Newer TypeScript language services enable `noUncheckedSideEffectImports`
 * and reject plain side-effect imports such as `import './parts-board.css'`
 * unless these ambient modules exist.
 */
declare module '*.css' {}
declare module '*.scss' {}
declare module '*.sass' {}
