import React from 'react';
import pqcBrandLogo from '../../assets/images/pqc_brand_logo_1798561367825.jpg';

interface ProductQualityLogoProps {
  className?: string;
}

/** Crisp corporate industrial emblem for Product Quality Check */
export const ProductQualityLogo: React.FC<ProductQualityLogoProps> = ({
  className = 'h-8 w-8',
}) => (
  <span
    className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden ${className}`}
  >
    <img
      src={pqcBrandLogo}
      alt="Product Quality Check emblem"
      className="h-full w-full scale-[1.45] object-contain mix-blend-multiply select-none"
    />
  </span>
);
