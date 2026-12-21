import { validateMetadata } from '../catalog/validation.js';
import { check } from '../enterprise/authority.js';
export function useTool(tool,metadata) {
  check(tool==='metadata-v1','TOOL_DISABLED');
  const result=validateMetadata(metadata);
  return {valid:!result.errors.length,errors:result.errors.length};
}
