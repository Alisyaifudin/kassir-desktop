import { afterEach, expect } from 'bun:test';
import { cleanup } from '@testing-library/react';
import * as matchers from '@testing-library/jest-dom/matchers';
import './real-modules';

expect.extend(matchers);

// Cleans up `render` after each test.
afterEach(() => {
  cleanup();
  // `cleanup` only unmounts the containers it created. Radix portals and the
  // nodes a test appends by hand (`document.body.append(input)`) live outside
  // them, and one left behind is visible to every later file — a leaked
  // `<input>` is how a `getByRole("textbox")` somewhere else starts finding two.
  document.body.innerHTML = '';
});