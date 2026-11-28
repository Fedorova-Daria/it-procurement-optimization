import { CheckCircle2, FileCheck2, FileUp, GitCompare, X } from 'lucide-react';
import { useRef, useState } from 'react';

interface PickedFile {
  file: File;
  slot: 1 | 2;
}

const ACCEPTED = ['xlsx', 'xls', 'csv', 'pdf', 'docx', 'doc'];

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

function fileExtension(name: string) {
  return name.split('.').pop()?.toLowerCase() ?? '';
}

export default function DocCheckSection() {
  const inputOneRef = useRef<HTMLInputElement>(null);
  const inputTwoRef = useRef<HTMLInputElement>(null);

  const [first, setFirst] = useState<PickedFile | null>(null);
  const [second, setSecond] = useState<PickedFile | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<string | null>(null);

  const pick =
    (slot: 1 | 2, setter: (value: PickedFile | null) => void) =>
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;

      if (!ACCEPTED.includes(fileExtension(file.name))) {
        setError(`Формат .${fileExtension(file.name)} не поддерживается`);
        setResult(null);
        return;
      }

      if (file.size > 25 * 1024 * 1024) {
        setError('Размер файла не должен превышать 25 МБ');
        setResult(null);
        return;
      }

      setError('');
      setResult(null);
      setter({ file, slot });
    };

  const clearSlot = (
    setter: (value: PickedFile | null) => void,
    ref: React.RefObject<HTMLInputElement | null>,
  ) => {
    setter(null);
    if (ref.current) ref.current.value = '';
    setResult(null);
  };

  const handleCompare = () => {
    if (!first || !second) return;

    setResult(
      `Файлы «${first.file.name}» и «${second.file.name}» приняты. Модуль сравнения документов появится в следующем обновлении.`,
    );
  };

  const renderCard = (
    slot: 1 | 2,
    title: string,
    picked: PickedFile | null,
    setter: (value: PickedFile | null) => void,
    ref: React.RefObject<HTMLInputElement | null>,
  ) => (
    <div className='doc-card'>
      <span className='doc-card__step'>{slot}</span>
      <h3>{title}</h3>
      <p>Excel, CSV, PDF или Word, до 25 МБ</p>

      <input
        ref={ref}
        type='file'
        accept='.xlsx,.xls,.csv,.pdf,.docx,.doc'
        onChange={pick(slot, setter)}
        hidden
      />

      {!picked ? (
        <button
          type='button'
          className='dropzone'
          onClick={() => ref.current?.click()}
        >
          <FileUp size={26} className='dropzone__icon' strokeWidth={1.6} />
          <strong>Выберите файл</strong>
          <span>или нажмите, чтобы открыть проводник</span>
        </button>
      ) : (
        <div className='picked-file'>
          <span className='picked-file__icon'>
            {fileExtension(picked.file.name).slice(0, 3).toUpperCase()}
          </span>
          <div className='picked-file__info'>
            <strong>{picked.file.name}</strong>
            <span>{formatFileSize(picked.file.size)}</span>
          </div>
          <button
            type='button'
            className='picked-file__remove'
            onClick={() => clearSlot(setter, ref)}
            aria-label='Убрать файл'
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div>
      <div className='section-head'>
        <div>
          <h2>Проверка документов</h2>
          <p>Сравнение двух версий документа: поиск расхождений в данных</p>
        </div>
      </div>

      <div className='doccheck'>
        <div className='doccheck__cards'>
          {renderCard(1, 'Исходный файл', first, setFirst, inputOneRef)}
          {renderCard(2, 'Файл для сравнения', second, setSecond, inputTwoRef)}
        </div>

        <button
          type='button'
          className='btn btn--primary doccheck__compare'
          disabled={!first || !second}
          onClick={handleCompare}
        >
          <GitCompare size={15} />
          Сравнить документы
        </button>

        {error && (
          <div className='alert alert--error doccheck__result' role='alert'>
            {error}
          </div>
        )}

        {result && (
          <div className='alert alert--info doccheck__result' role='status'>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
              {result}
            </span>
          </div>
        )}

        {!first && !second && !error && (
          <p
            style={{
              marginTop: 16,
              fontSize: 12.5,
              color: 'var(--ink-faint)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <FileCheck2 size={14} />
            Загрузите оба файла, чтобы активировать сравнение
          </p>
        )}
      </div>
    </div>
  );
}
