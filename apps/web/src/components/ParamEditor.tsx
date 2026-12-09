import { useEffect, useState } from 'react';
import { Code2, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { parseActionParamsJson, type ActionParams, type JsonValue } from '@tiksync/shared';
import { useTranslation } from '../i18n';

type ParamValueType = 'number' | 'string' | 'boolean';

interface ParamRow {
  id: string;
  key: string;
  type: ParamValueType;
  value: string;
}

const PRESET_PARAMS: ReadonlyArray<{
  key: string;
  labelEs: string;
  labelEn: string;
  type: ParamValueType;
  defaultValue: string;
}> = [
  { key: 'duration', labelEs: '+ Duración (s)', labelEn: '+ Duration (s)', type: 'number', defaultValue: '10' },
  { key: 'intensity', labelEs: '+ Intensidad', labelEn: '+ Intensity', type: 'number', defaultValue: '2' },
  { key: 'speed', labelEs: '+ Velocidad', labelEn: '+ Speed', type: 'number', defaultValue: '32' },
  { key: 'amount', labelEs: '+ Cantidad', labelEn: '+ Amount', type: 'number', defaultValue: '3' },
  { key: 'power', labelEs: '+ Fuerza', labelEn: '+ Power', type: 'number', defaultValue: '50' },
  { key: 'radius', labelEs: '+ Radio', labelEn: '+ Radius', type: 'number', defaultValue: '15' },
];

interface ParamEditorProps {
  label: string;
  valueJson: string;
  onChangeJson: (nextJson: string) => void;
  helperText?: string;
  showPresets?: boolean;
}

function toRows(params: ActionParams): ParamRow[] {
  return Object.entries(params).map(([key, val], idx) => {
    let type: ParamValueType = 'string';
    let value = '';
    if (typeof val === 'number') {
      type = 'number';
      value = String(val);
    } else if (typeof val === 'boolean') {
      type = 'boolean';
      value = val ? 'true' : 'false';
    } else if (typeof val === 'string') {
      type = 'string';
      value = val;
    } else {
      type = 'string';
      value = JSON.stringify(val);
    }
    return { id: `${idx}-${key}`, key, type, value };
  });
}

function rowsToJson(rows: ParamRow[]): string {
  const result: Record<string, JsonValue> = {};
  for (const row of rows) {
    const cleanKey = row.key.trim();
    if (!cleanKey) continue;
    if (row.type === 'number') {
      const parsed = Number(row.value);
      result[cleanKey] = Number.isFinite(parsed) ? parsed : 0;
    } else if (row.type === 'boolean') {
      result[cleanKey] = row.value === 'true';
    } else {
      result[cleanKey] = row.value;
    }
  }
  return JSON.stringify(result);
}

/**
 * Editor visual de parámetros JSON clave-valor con pestaña de edición JSON directa.
 */
export function ParamEditor({
  label,
  valueJson,
  onChangeJson,
  helperText,
  showPresets = false,
}: ParamEditorProps) {
  const { tr } = useTranslation();
  const [mode, setMode] = useState<'visual' | 'json'>('visual');
  const [rows, setRows] = useState<ParamRow[]>(() => toRows(parseActionParamsJson(valueJson)));
  const [rawText, setRawText] = useState(valueJson || '{}');
  const [jsonError, setJsonError] = useState<string | null>(null);

  useEffect(() => {
    setRawText(valueJson || '{}');
    setRows(toRows(parseActionParamsJson(valueJson)));
    setJsonError(null);
  }, [valueJson]);

  const updateRows = (nextRows: ParamRow[]): void => {
    setRows(nextRows);
    const serialized = rowsToJson(nextRows);
    setRawText(serialized);
    onChangeJson(serialized);
  };

  const handleAddRow = (): void => {
    updateRows([
      ...rows,
      {
        id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        key: '',
        type: 'number',
        value: '1',
      },
    ]);
  };

  const handleAddPreset = (preset: (typeof PRESET_PARAMS)[number]): void => {
    const existingIndex = rows.findIndex((r) => r.key.trim().toLowerCase() === preset.key);
    if (existingIndex >= 0) return;
    updateRows([
      ...rows,
      {
        id: `preset-${preset.key}-${Date.now()}`,
        key: preset.key,
        type: preset.type,
        value: preset.defaultValue,
      },
    ]);
  };

  const handleRowChange = (id: string, patch: Partial<ParamRow>): void => {
    const next = rows.map((row) => {
      if (row.id !== id) return row;
      const updated = { ...row, ...patch };
      if (patch.type === 'boolean' && updated.value !== 'true' && updated.value !== 'false') {
        updated.value = 'true';
      }
      if (patch.type === 'number' && Number.isNaN(Number(updated.value))) {
        updated.value = '0';
      }
      return updated;
    });
    updateRows(next);
  };

  const handleRemoveRow = (id: string): void => {
    updateRows(rows.filter((r) => r.id !== id));
  };

  const handleRawJsonChange = (text: string): void => {
    setRawText(text);
    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        setJsonError(tr('Debe ser un objeto JSON (ej: {"amount": 5})', 'Must be a JSON object (e.g. {"amount": 5})'));
        return;
      }
      setJsonError(null);
      onChangeJson(JSON.stringify(parsed));
    } catch {
      setJsonError(tr('JSON inválido', 'Invalid JSON'));
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-zinc-300">{label}</label>
        <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setMode('visual')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 transition ${
              mode === 'visual' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            Visual
          </button>
          <button
            type="button"
            onClick={() => setMode('json')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 transition ${
              mode === 'json' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Code2 className="h-3 w-3" />
            JSON
          </button>
        </div>
      </div>

      {helperText && <p className="text-xs text-zinc-500">{helperText}</p>}

      {mode === 'visual' ? (
        <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
          {rows.length === 0 ? (
            <p className="text-xs text-zinc-500">
              {tr('Sin parámetros definidos (usará objeto vacío {}).', 'No parameters defined (empty object {} will be used).')}
            </p>
          ) : (
            <div className="space-y-2">
              {rows.map((row) => (
                <div key={row.id} className="grid grid-cols-12 items-center gap-2">
                  <input
                    type="text"
                    value={row.key}
                    onChange={(e) => handleRowChange(row.id, { key: e.target.value })}
                    placeholder={tr('clave (ej: amount)', 'key (e.g. amount)')}
                    className="col-span-4 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
                  />
                  <select
                    value={row.type}
                    onChange={(e) =>
                      handleRowChange(row.id, { type: e.target.value as ParamValueType })
                    }
                    className="col-span-3 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-200 focus:border-fuchsia-500 focus:outline-none"
                  >
                    <option value="number">{tr('Número', 'Number')}</option>
                    <option value="string">{tr('Texto', 'String')}</option>
                    <option value="boolean">{tr('Booleano', 'Boolean')}</option>
                  </select>
                  {row.type === 'boolean' ? (
                    <select
                      value={row.value}
                      onChange={(e) => handleRowChange(row.id, { value: e.target.value })}
                      className="col-span-4 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                    >
                      <option value="true">true</option>
                      <option value="false">false</option>
                    </select>
                  ) : (
                    <input
                      type={row.type === 'number' ? 'number' : 'text'}
                      step="any"
                      value={row.value}
                      onChange={(e) => handleRowChange(row.id, { value: e.target.value })}
                      placeholder={tr('valor', 'value')}
                      className="col-span-4 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveRow(row.id)}
                    className="col-span-1 flex justify-center rounded-lg p-1.5 text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-400"
                    title={tr('Eliminar parámetro', 'Delete parameter')}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={handleAddRow}
              className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-zinc-700 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-fuchsia-500/60 hover:text-fuchsia-300"
            >
              <Plus className="h-3.5 w-3.5" />
              {tr('Agregar parámetro', 'Add parameter')}
            </button>

            {showPresets &&
              PRESET_PARAMS.filter(
                (p) => !rows.some((r) => r.key.trim().toLowerCase() === p.key),
              ).map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => handleAddPreset(preset)}
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-cyan-300 transition hover:border-cyan-500/50 hover:bg-cyan-500/10"
                >
                  {tr(preset.labelEs, preset.labelEn)}
                </button>
              ))}
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <textarea
            rows={4}
            value={rawText}
            onChange={(e) => handleRawJsonChange(e.target.value)}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
          />
          {jsonError && <p className="text-xs text-rose-400">{jsonError}</p>}
        </div>
      )}
    </div>
  );
}
