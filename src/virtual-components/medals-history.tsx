import Image from 'next/image'

export default function MedalsHistory(props: { history: number[] }) {
  return props.history.map((position, idx) => {
    let imageSrc = ''
    let alt = ''

    switch (position) {
      case 1:
        imageSrc = '/cockade_gold.png'
        alt = '1'
        break
      case 2:
        imageSrc = '/cockade_silver.png'
        alt = '2'
        break
      case 3:
        imageSrc = '/cockade_bronze.png'
        alt = '3'
        break
      default:
        return (
          <div
            key={idx}
            className="flex h-6 w-6 items-center justify-center text-[1.125rem] font-medium text-current"
          >
            X
          </div>
        )
    }

    return (
      // immagine 39x49: il cerchio della coccarda è centrato al 34% dell'altezza
      <div key={idx} className="relative h-[1.875rem] w-6 shrink-0">
        <Image
          src={imageSrc}
          alt={alt}
          width={39}
          height={49}
          className="h-full w-full"
        />
        <span className="absolute inset-x-0 top-0 flex h-[1.375rem] items-center justify-center text-[0.8125rem] font-bold leading-none text-black">
          {position}
        </span>
      </div>
    )
  })
}
