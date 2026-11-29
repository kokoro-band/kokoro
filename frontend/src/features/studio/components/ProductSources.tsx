import { Type } from "@/components/kokoro/Type"
import type { RetailProduct } from "../types"

export function ProductSources({ product }: { product: RetailProduct }) {
  return (
    <section className="library-sources" aria-label="상품 출처">
      <Type variant="label">
        {product.brand} {product.articleNumber}
      </Type>
      <Type variant="caption">{product.priceObservedOn} 가격 확인</Type>
      <div>
        <a href={product.manufacturerUrl} target="_blank" rel="noreferrer">
          제조사 규격
        </a>
        {product.offers.map((offer) => (
          <a key={offer.url} href={offer.url} target="_blank" rel="noreferrer">
            {offer.store} 상품
          </a>
        ))}
      </div>
    </section>
  )
}
