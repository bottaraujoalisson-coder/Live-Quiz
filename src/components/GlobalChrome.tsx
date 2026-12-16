export const GLOBAL_FOOTER_TEXT =
  '© Todos os direitos reservados à Level Up Live | Desenvolvido por Alisson Araújo Bott.';

export const WHATSAPP_SUPPORT_URL =
  'https://wa.me/5518997432487?text=Ol%C3%A1%21%20Estou%20utilizando%20a%20plataforma%20Level%20Up%20Live%20e%20preciso%20de%20ajuda%20com%20o%20suporte.%20Poderiam%20me%20ajudar%3F';

interface PlatformGlobalChromeProps {
  hideWhatsApp?: boolean;
  hideFooter?: boolean;
  hasMobileBottomNav?: boolean;
}

export function WhatsAppSupportButton({
  hasMobileBottomNav = false,
}: {
  hasMobileBottomNav?: boolean;
}) {
  return (
    <a
      href={WHATSAPP_SUPPORT_URL}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="global-whatsapp-support-btn"
      aria-label="Precisa de ajuda? Fale com nosso suporte via WhatsApp"
      className={`fixed ${
        hasMobileBottomNav
          ? 'hidden lg:inline-flex bottom-11'
          : 'inline-flex bottom-11'
      } right-2.5 sm:right-5 z-40 items-center gap-1.5 sm:gap-2 rounded-full bg-[#121726]/95 hover:bg-[#1A2136] text-slate-100 font-bold shadow-[0_8px_24px_rgba(0,0,0,0.45)] border border-[#00D8FF]/30 px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:px-4 sm:py-2.5 text-[11px] sm:text-xs transition-all duration-150 hover:scale-[1.02] active:scale-[0.98] max-w-[calc(100vw-20px)] backdrop-blur-md`}
      style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <svg
        viewBox="0 0 32 32"
        className="w-4 h-4 sm:w-4.5 sm:h-4.5 shrink-0 fill-[#25D366]"
        aria-hidden="true"
      >
        <path d="M16 3C8.832 3 3 8.832 3 16c0 2.29.602 4.525 1.745 6.494L3 29l6.688-1.724A12.94 12.94 0 0 0 16 29c7.168 0 13-5.832 13-13S23.168 3 16 3zm0 23.6a10.55 10.55 0 0 1-5.38-1.47l-.386-.23-3.968 1.022 1.055-3.866-.251-.398A10.55 10.55 0 0 1 5.4 16C5.4 10.156 10.156 5.4 16 5.4S26.6 10.156 26.6 16 21.844 26.6 16 26.6zm5.812-7.915c-.318-.159-1.882-.928-2.174-1.034-.291-.106-.503-.159-.715.159s-.821 1.034-1.006 1.246c-.185.212-.371.238-.689.08-.318-.159-1.342-.494-2.556-1.577-.945-.843-1.583-1.884-1.768-2.202-.185-.318-.02-.49.139-.648.143-.143.318-.371.477-.556.159-.186.212-.318.318-.53s.053-.398-.027-.557c-.08-.159-.715-1.723-.98-2.359-.258-.619-.521-.535-.715-.545l-.609-.011c-.212 0-.556.08-.848.398s-1.113 1.087-1.113 2.65 1.14 3.074 1.299 3.286c.159.212 2.243 3.424 5.434 4.801.759.328 1.352.523 1.814.67.762.242 1.455.208 2.003.126.611-.091 1.882-.769 2.147-1.512.265-.742.265-1.378.185-1.512-.079-.132-.291-.212-.609-.371z" />
      </svg>
      <span className="sm:hidden leading-none">Suporte</span>
      <span className="sr-only sm:not-sr-only sm:inline truncate leading-none">
        Precisa de ajuda? Fale com nosso suporte
      </span>
    </a>
  );
}

export function GlobalFooter({
  hasMobileBottomNav = false,
}: {
  hasMobileBottomNav?: boolean;
}) {
  return (
    <footer
      data-testid="global-fixed-footer"
      className={
        hasMobileBottomNav
          ? 'hidden lg:block fixed bottom-0 inset-x-0 z-30 bg-[#06080F]/95 border-t border-white/10 px-3 py-1 sm:py-2 text-center'
          : 'fixed bottom-0 inset-x-0 z-30 bg-[#06080F]/95 border-t border-white/10 px-3 py-1 sm:py-2 text-center'
      }
      style={{ paddingBottom: 'calc(0.3rem + env(safe-area-inset-bottom, 0px))' }}
    >
      <p className="text-[10px] sm:text-xs font-medium text-slate-400 leading-tight break-words">
        {GLOBAL_FOOTER_TEXT}
      </p>
    </footer>
  );
}

export function PlatformGlobalChrome({
  hideWhatsApp = false,
  hideFooter = false,
  hasMobileBottomNav = false,
}: PlatformGlobalChromeProps) {
  return (
    <>
      {!hideWhatsApp && <WhatsAppSupportButton hasMobileBottomNav={hasMobileBottomNav} />}
      {!hideFooter && <GlobalFooter hasMobileBottomNav={hasMobileBottomNav} />}
    </>
  );
}
