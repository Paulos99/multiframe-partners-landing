/* Точка входа первого экрана. Собирается esbuild в js/hero.bundle.js вместе с three (только нужные классы). */
import { mountHero } from "./hero3d.js";

/* Шапка над тёмным первым экраном: тёмное стекло и светлые знаки; ниже по странице — как раньше. */
function headerTheme() {
  const header = document.querySelector("[data-header]");
  const intro = document.querySelector(".intro");
  if (!header || !intro) return;
  const logo = header.querySelector(".logo-link img");
  const darkLogo = logo && logo.getAttribute("src").replace("logo.svg", "logo-white.svg");
  const lightLogo = logo && logo.getAttribute("src");
  let ticking = false;
  const update = () => {
    ticking = false;
    const on = intro.getBoundingClientRect().bottom > header.offsetHeight * 0.6;
    if (header.classList.contains("on-dark") === on) return;
    header.classList.toggle("on-dark", on);
    if (logo) logo.setAttribute("src", on ? darkLogo : lightLogo);
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  update();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
}

headerTheme();
const host = document.querySelector("[data-hero3d]");
if (host) mountHero(host);
