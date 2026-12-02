/// <reference types="@testing-library/jest-dom/vitest" />
import * as matchers from '@testing-library/jest-dom/matchers';
import { cleanup } from '@testing-library/react';
import { afterEach, expect } from 'vitest';

// Register explicitly on this file's `expect` (the auto-extending
// '@testing-library/jest-dom/vitest' entry was intermittently not applied).
expect.extend(matchers);
afterEach(() => cleanup());
