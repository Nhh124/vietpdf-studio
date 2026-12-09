import { useCallback, useEffect, useState } from 'react';
import {
  type AppRoute,
  type ConvertTarget,
  type PdfProToolId,
  type PolicyTab,
} from './types';
import { Navbar } from './components/Navbar';
import { HomeHero } from './components/HomeHero';
import { Footer } from './components/Footer';
import { ConvertPage } from './components/ConvertPage';
import { ImageToExcelPage } from './components/ImageToExcelPage';
import { PdfEditorPage } from './components/PdfEditorPage';
import { PdfProToolsPage } from './components/PdfProToolsPage';
import { PolicyPage } from './components/PolicyPage';
import { FloatingQrWidget } from './components/FloatingQrWidget';
import { DonateModal } from './components/DonateModal';
import { ConsentBanner } from './components/ConsentBanner';

interface ParsedHashRoute {
  route: AppRoute;
  convertTarget?: ConvertTarget;
  policyTab?: PolicyTab;
  proTool?: PdfProToolId;
}

const VALID_PRO_TOOLS: PdfProToolId[] = [
  'merge',
  'split',
  'compress',
  'img-to-pdf',
  'pdf-to-img',
  'protect',
  'searchable-ocr',
  'compare',
  'bates-header',
  'crop-meta',
];

function parseHash(rawHash: string): ParsedHashRoute {
  const cleaned = rawHash
    .replace(/^#/, '')
    .trim()
    .toLowerCase()
    .replace(/\/+$/, '');

  const normalized = cleaned === '' ? '/' : cleaned.startsWith('/') ? cleaned : `/${cleaned}`;

  if (normalized.startsWith('/tools/')) {
    const toolSlug = normalized.slice('/tools/'.length) as PdfProToolId;
    if (VALID_PRO_TOOLS.includes(toolSlug)) {
      return { route: 'tools', proTool: toolSlug };
    }
    return { route: 'tools', proTool: 'merge' };
  }

  switch (normalized) {
    case '/':
    case '/home':
      return { route: 'home' };
    case '/convert':
      return { route: 'convert' };
    case '/convert-excel':
      return { route: 'convert', convertTarget: 'excel' };
    case '/convert-docx':
      return { route: 'convert', convertTarget: 'docx' };
    case '/image-excel':
    case '/scan-excel':
      return { route: 'image-excel' };
    case '/editor':
      return { route: 'editor' };
    case '/tools':
    case '/pro':
      return { route: 'tools', proTool: 'merge' };
    case '/policy':
      return { route: 'policy', policyTab: 'privacy' };
    case '/privacy':
      return { route: 'policy', policyTab: 'privacy' };
    case '/terms':
      return { route: 'policy', policyTab: 'terms' };
    case '/copyright':
      return { route: 'policy', policyTab: 'copyright' };
    case '/donate-policy':
      return { route: 'policy', policyTab: 'donate-policy' };
    default:
      return { route: 'home' };
  }
}

const ROUTE_TO_HASH: Record<AppRoute, string> = {
  home: '#/',
  convert: '#/convert',
  'image-excel': '#/image-excel',
  editor: '#/editor',
  tools: '#/tools',
  policy: '#/policy',
};

const POLICY_TAB_TO_HASH: Record<PolicyTab, string> = {
  privacy: '#/privacy',
  terms: '#/terms',
  copyright: '#/copyright',
  'donate-policy': '#/donate-policy',
};

const ROUTE_TITLES: Record<AppRoute, string> = {
  home: 'VietPDF Studio — Bộ Công Cụ PDF Pro Chuẩn PhantomPDF Miễn Phí 100% Cục Bộ',
  convert: 'Chuyển đổi PDF sang Excel (.xlsx) & Word (.docx) — VietPDF Studio',
  'image-excel': 'Scan Hình Ảnh thành Excel (.xlsx) — Lọc dấu đỏ & Đối soát 101% — VietPDF Studio',
  editor: 'Trình sửa PDF Pro (Con dấu, True Redact, Biểu mẫu & Ký tên) — VietPDF Studio',
  tools: 'Hộp Công Cụ PDF Pro (Gộp, Tách, Nén, Mật khẩu, OCR, So sánh, Bates) — VietPDF Studio',
  policy: 'Chính sách Bảo mật & Pháp lý — VietPDF Studio',
};

export function App() {
  const initialParsed = parseHash(
    typeof window !== 'undefined' ? window.location.hash : '#/'
  );

  const [route, setRoute] = useState<AppRoute>(initialParsed.route);
  const [convertTarget, setConvertTarget] = useState<ConvertTarget>(
    initialParsed.convertTarget ?? 'excel'
  );
  const [policyTab, setPolicyTab] = useState<PolicyTab>(
    initialParsed.policyTab ?? 'privacy'
  );
  const [proTool, setProTool] = useState<PdfProToolId>(
    initialParsed.proTool ?? 'merge'
  );
  const [editorInitialFile, setEditorInitialFile] = useState<File | null>(null);
  const [isDonateOpen, setIsDonateOpen] = useState(false);

  // Sync with browser hash navigation (Back / Forward / Direct hash links)
  useEffect(() => {
    const syncFromHash = () => {
      const parsed = parseHash(window.location.hash);
      setRoute(parsed.route);
      if (parsed.convertTarget) {
        setConvertTarget(parsed.convertTarget);
      }
      if (parsed.policyTab) {
        setPolicyTab(parsed.policyTab);
      }
      if (parsed.proTool) {
        setProTool(parsed.proTool);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    };

    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  // Update browser tab title per active route
  useEffect(() => {
    document.title = ROUTE_TITLES[route];
  }, [route]);

  const setHashSafely = useCallback((nextHash: string) => {
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleNavigate = useCallback(
    (nextRoute: AppRoute) => {
      setRoute(nextRoute);
      if (nextRoute === 'policy') {
        setHashSafely(ROUTE_TO_HASH.policy);
      } else {
        setHashSafely(ROUTE_TO_HASH[nextRoute]);
      }
    },
    [setHashSafely]
  );

  const handleStartConvert = useCallback(
    (target: ConvertTarget) => {
      setConvertTarget(target);
      setRoute('convert');
      setHashSafely(target === 'excel' ? '#/convert-excel' : '#/convert-docx');
    },
    [setHashSafely]
  );

  const handleOpenEditorWithFile = useCallback(
    (file: File) => {
      setEditorInitialFile(file);
      setRoute('editor');
      setHashSafely('#/editor');
    },
    [setHashSafely]
  );

  const handleClearEditorFile = useCallback(() => {
    setEditorInitialFile(null);
  }, []);

  const handleOpenPolicy = useCallback(
    (tab: PolicyTab) => {
      setPolicyTab(tab);
      setRoute('policy');
      setHashSafely(POLICY_TAB_TO_HASH[tab]);
    },
    [setHashSafely]
  );

  const handleOpenProTool = useCallback(
    (tool: PdfProToolId) => {
      setProTool(tool);
      setRoute('tools');
      setHashSafely(`#/tools/${tool}`);
    },
    [setHashSafely]
  );

  const handleOpenDonate = useCallback(() => {
    setIsDonateOpen(true);
  }, []);

  const handleCloseDonate = useCallback(() => {
    setIsDonateOpen(false);
  }, []);

  const handleOpenDonatePolicyFromModal = useCallback(() => {
    setIsDonateOpen(false);
    handleOpenPolicy('donate-policy');
  }, [handleOpenPolicy]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar
        currentRoute={route}
        onNavigate={handleNavigate}
        onOpenDonate={handleOpenDonate}
      />

      <main className="flex-1">
        {route === 'home' && (
          <HomeHero
            onStartConvert={handleStartConvert}
            onOpenImageExcel={() => handleNavigate('image-excel')}
            onOpenEditor={() => handleNavigate('editor')}
            onOpenProTool={handleOpenProTool}
            onOpenPolicy={handleOpenPolicy}
            onOpenDonate={handleOpenDonate}
          />
        )}

        {route === 'convert' && (
          <ConvertPage
            initialTarget={convertTarget}
            onOpenInEditor={handleOpenEditorWithFile}
            onOpenDonate={handleOpenDonate}
          />
        )}

        {route === 'image-excel' && (
          <ImageToExcelPage
            onOpenDonate={handleOpenDonate}
            onOpenPrivacy={() => handleOpenPolicy('privacy')}
          />
        )}

        {route === 'editor' && (
          <PdfEditorPage
            initialFile={editorInitialFile}
            onClearInitialFile={handleClearEditorFile}
            onOpenDonate={handleOpenDonate}
          />
        )}

        {route === 'tools' && (
          <PdfProToolsPage
            initialTool={proTool}
            onToolChange={(t) => {
              setProTool(t);
              setHashSafely(`#/tools/${t}`);
            }}
            onOpenDonate={handleOpenDonate}
          />
        )}

        {route === 'policy' && (
          <PolicyPage
            initialTab={policyTab}
            onOpenDonate={handleOpenDonate}
          />
        )}
      </main>

      <Footer
        onNavigate={handleNavigate}
        onStartConvert={handleStartConvert}
        onOpenPolicy={handleOpenPolicy}
        onOpenDonate={handleOpenDonate}
      />

      {/* Pinned bottom-right on EVERY page */}
      <FloatingQrWidget onOpenDonate={handleOpenDonate} />

      <DonateModal
        isOpen={isDonateOpen}
        onClose={handleCloseDonate}
        onOpenDonatePolicy={handleOpenDonatePolicyFromModal}
      />

      <ConsentBanner onOpenPolicy={handleOpenPolicy} />
    </div>
  );
}

export default App;
