// For the type checker only; never loaded by Chrome. Browser features TypeScript does not know yet.
type TaskPriority = 'user-blocking' | 'user-visible' | 'background';
interface TaskSignal extends AbortSignal { readonly priority: TaskPriority }
declare class TaskController extends AbortController {
  constructor(options?: { priority?: TaskPriority });
  readonly signal: TaskSignal;
}
declare const scheduler: {
  yield(): Promise<void>;
  postTask<T>(callback: () => T | Promise<T>, options?: { signal?: AbortSignal; priority?: TaskPriority }): Promise<T>;
};
