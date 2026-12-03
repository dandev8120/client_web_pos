export interface BatchSuccess<T, R> {
  item: T;
  value: R;
}

export interface BatchFailure<T> {
  item: T;
  error: unknown;
}

export interface BatchResult<T, R> {
  succeeded: BatchSuccess<T, R>[];
  failed: BatchFailure<T>[];
}
