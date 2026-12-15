import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';

// jsdom ne sait pas créer d'URL pour un Blob : aperçu factice dans les tests.
URL.createObjectURL = () => 'blob:test';
URL.revokeObjectURL = () => undefined;
