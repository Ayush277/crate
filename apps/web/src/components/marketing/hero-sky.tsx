/** Behind the headline: hatching inside the page's two guide lines, and two thin circles with a light on each. */
export function HeroArcs() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-[110px] bottom-0 overflow-hidden">
      <span className="absolute inset-y-0 left-1/2 w-[1240px] -translate-x-1/2 max-xl:hidden">
        <span className="site-hatch inset-y-0 left-0" />
        <span className="site-hatch inset-y-0 right-0" />
      </span>
      <svg className="site-arcs max-md:!top-6 max-md:!size-[700px]" viewBox="0 0 1120 1120">
        <circle cx="560" cy="560" r="470" />
        <circle cx="560" cy="700" r="430" />
        <circle cx="560" cy="560" r="470" pathLength={100} className="site-arc-light" />
        <circle cx="560" cy="700" r="430" pathLength={100} className="site-arc-light" />
      </svg>
    </div>
  );
}

/** The blue light behind the product window. Put it first inside a `relative` box that holds the window. */
export function HeroDawn() {
  return <div aria-hidden className="site-dawn" />;
}

/** Small crosses where a ruled box meets the page's guide lines. */
export function Crosses() {
  return (
    <span aria-hidden className="max-xl:hidden">
      <i className="site-cross left-0 top-0" />
      <i className="site-cross left-full top-0" />
      <i className="site-cross left-0 top-full" />
      <i className="site-cross left-full top-full" />
    </span>
  );
}
