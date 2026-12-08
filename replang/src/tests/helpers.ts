import { expect, } from 'bun:test';
import { Response } from '../lib/response';

export function expectSuccess<T>(response: Response<T>) {
    expect(response.success).toBe(true);
    if (!response.success) {
        console.log(response.error.details?.issues)
        throw new Error(response.error.message);
    }

  return response;
}

export function expectFailure<T>(response: Response<T>) {
  expect(response.success).toBe(false);

  if (response.success) {
    throw new Error('Expected a failure response but got success');
  }

  return response;
}