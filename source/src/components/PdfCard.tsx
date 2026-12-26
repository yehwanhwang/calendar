import { useRef, useState } from 'react';
import { useStore } from '../store';
import type { CalEvent, Comment } from '../lib/types';
import { PDF_MAX, PDF_PER_PICK, looksPdf, pdfName, pdfSize, type PdfFile } from '../lib/pdfFile';
import { Icon } from './ui';

/** 대화 속 PDF 한 개: 이름과 크기가 보이는 카드. 누르면 열린다 */
export function PdfCard({ file, state, onOpen, onMenu }: { file: Pick<PdfFile, 'name' | 'size'>; state?: string; onOpen?: () => void; onMenu?: () => void }) {
  return (
    <button
      type="button"
      className={`pdf-card ${onOpen ? '' : 'sending'}`}
      disabled={!onOpen}
      onClick={onOpen}
      onContextMenu={(e) => {
        if (!onMenu) return;
        e.preventDefault();
        onMenu();
      }}
      aria-label={`${file.name} 열기`}
    >
      <span className="pdf-ic">
        <Icon name="file" size={22} />
      </span>
      <span className="pdf-t">
        <b>{file.name}</b>
        <small>{state ?? `PDF · ${pdfSize(file.size)}`}</small>
      </span>
    </button>
  );
}

/** PDF 고르기 → 올리기 → 하나마다 말 하나로 보내기, 그리고 열기 */
export function usePdf(event: CalEvent | undefined, onSent: (c: Comment) => void) {
  const { repo, addComment, showToast } = useStore();
  const [sending, setSending] = useState<Array<{ key: string; name: string; size: number }>>([]);
  const [opening, setOpening] = useState<string | null>(null);
  const seq = useRef(0);

  const send = async (picked: File[]) => {
    if (!event || !picked.length) return;
    if (picked.length > PDF_PER_PICK) showToast(`PDF 는 한 번에 ${PDF_PER_PICK}개까지 보내요.`);
    const jobs: Array<{ key: string; file: File }> = [];
    for (const file of picked.slice(0, PDF_PER_PICK)) {
      const head = await file
        .slice(0, 1024)
        .arrayBuffer()
        .then((b) => new Uint8Array(b))
        .catch(() => new Uint8Array(0));
      if (!looksPdf(head)) showToast('PDF 파일만 올릴 수 있어요.');
      else if (file.size > PDF_MAX) showToast(`PDF 는 ${pdfSize(PDF_MAX)}까지 올릴 수 있어요.`);
      else jobs.push({ key: `pdf${seq.current++}`, file });
    }
    setSending((l) => [...l, ...jobs.map((j) => ({ key: j.key, name: pdfName(j.file.name), size: j.file.size }))]);
    for (const j of jobs) {
      try {
        onSent(await addComment(event, '', undefined, await repo.uploadPdf(j.file)));
      } catch (e) {
        showToast((e as Error).message || 'PDF 를 올리지 못했어요. 다시 해 주세요.');
      } finally {
        setSending((l) => l.filter((x) => x.key !== j.key));
      }
    }
  };

  /** 브라우저가 PDF 를 보여 줄 수 있으면 새 탭으로, 아니면(폰 브라우저) 내려받는다 */
  const open = async (file: PdfFile) => {
    if (opening) return;
    // 받은 뒤에 열면 팝업으로 막히므로 누른 순간 빈 탭을 먼저 연다
    const tab = navigator.pdfViewerEnabled ? window.open('', '_blank') : null;
    setOpening(file.id);
    try {
      const blob = await repo.pdfBlob(file.id);
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      if (tab && !tab.closed) tab.location.href = url;
      else {
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        a.click();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
    } catch (e) {
      tab?.close();
      showToast((e as Error).message || 'PDF 를 열지 못했어요. 다시 해 주세요.');
    } finally {
      setOpening(null);
    }
  };

  return { sending, opening, send, open };
}
