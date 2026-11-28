export interface DataScopeRuleDto {
  requestType?: string;
  excludedPaths: string[];
  all: boolean;
  dataType: 'input' | 'datetime';
  input?: string;
  values: string[];
  numberRanges: { from: string; to: string }[];
  dateRanges: { from: string; to: string }[];
}

export interface DataScopesDto {
  mode: 'full' | 'limited';
  inherit: boolean;
  scopes: Record<string, DataScopeRuleDto>;
}

export interface DataScopeFieldDto {
  name: string;
  clrType: string;
  valueType: 'string' | 'number' | 'boolean' | 'guid' | 'enum' | 'date';
  dataType: 'input' | 'datetime';
  values: string[];
  paths: string[];
}

export interface DataScopeCatalogDto {
  requests: { name: string; label: string; fields: DataScopeFieldDto[] }[];
}
