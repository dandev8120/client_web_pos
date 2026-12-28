/** MeController / AccessControlController → DataScopesRequest và DataScopeCatalog. */
export interface DataScopeRule {
  requestType?: string;
  excludedPaths: string[];
  all: boolean;
  dataType: 'input' | 'datetime';
  input?: string;
  values: string[];
  numberRanges: { from: string; to: string }[];
  dateRanges: { from: string; to: string }[];
}

export interface DataScopesRequest {
  mode: 'full' | 'limited';
  inherit: boolean;
  scopes: Record<string, DataScopeRule>;
}

export interface DataScopeFieldDescriptor {
  name: string;
  clrType: string;
  valueType: 'string' | 'number' | 'boolean' | 'guid' | 'enum' | 'date';
  dataType: 'input' | 'datetime';
  values: string[];
  paths: string[];
}

export interface DataScopeCatalog {
  requests: { name: string; label: string; fields: DataScopeFieldDescriptor[] }[];
}
