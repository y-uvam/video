// Shim: the canonical frame-by-frame engine lives in cartoon-common.
// Existing episodes import from here; new episodes should import
// '../cartoon-common/cartoon_engine.js' directly.
export * from '../cartoon-common/cartoon_engine.js';
