import { Link } from "@/i18n/navigation";
import { inputClass } from "@/components/ui/input-class";

/** Search box and filter links. Both live in the address, so a view can be reloaded or shared. keep: other parts of the address that stay */
export function Filters({ action, pathname, label, button, q, filter, options, keep }: { keep?: Record<string, string>; action: string; pathname: string; label: string; button: string; q: string; filter: string; options: [value: string, label: string][] }) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-4">
      <form role="search" action={action} className="flex w-full gap-2 sm:w-auto">
        <input type="search" name="q" defaultValue={q} aria-label={label} placeholder={label} className={`input sm:w-72 ${inputClass}`} />
        {filter !== options[0][0] && <input type="hidden" name="filter" value={filter} />}
        {Object.entries(keep ?? {}).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <button className="btn h-12 border-base-300 bg-transparent font-normal">{button}</button>
      </form>
      <div className="flex flex-wrap gap-1">
        {options.map(([value, text]) => (
          <Link key={value} href={{ pathname, query: { ...keep, ...(q && { q }), ...(value !== options[0][0] && { filter: value }) } }} aria-current={value === filter ? "true" : undefined} className="flex min-h-11 items-center rounded-full px-4 text-sm hover:bg-base-300/60 aria-[current=true]:bg-base-300">
            {text}
          </Link>
        ))}
      </div>
    </div>
  );
}
