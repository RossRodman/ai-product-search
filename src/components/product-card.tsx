import type { ProductResult } from "@/lib/search-response";

export function ProductCard({ product }: { product: ProductResult }) {
  return (
    <article
      data-testid="product-card"
      data-product-id={product.id}
      className="flex flex-col gap-2 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-medium leading-snug">{product.name}</h3>
        <p data-testid="price" className="shrink-0 font-semibold">
          {product.price.formatted}
        </p>
      </div>
      <p className="text-sm text-neutral-500">
        {product.brand} · {product.category}
      </p>
      <p className="line-clamp-2 text-sm text-neutral-600 dark:text-neutral-400">{product.description}</p>
      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
        {product.dietary.map((tag) => (
          <span key={tag} className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs dark:bg-neutral-800">
            {tag}
          </span>
        ))}
        <span className={`ml-auto text-xs ${product.inStock ? "text-green-600" : "text-neutral-400"}`}>
          {product.inStock ? `In stock (${product.stockQty})` : "Out of stock"}
        </span>
      </div>
    </article>
  );
}
