import { authenticate } from "../shopify.server";
import { useLoaderData, useFetcher } from "react-router";
import { useEffect, useState } from "react";
import { useAppBridge } from "@shopify/app-bridge-react"; 

export const loader = async ({ request }) => {
  await authenticate.admin(request);

  const response = await fetch("https://fakestoreapi.com/products");
  const products = await response.json();

  return { products };
};

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  const formData = await request.formData();

  const title = formData.get("title");
  const price = formData.get("price");
  const image = formData.get("image");
  const description = formData.get("description");

  // STEP 1: Create Product
  const response = await admin.graphql(
    `#graphql
      mutation productCreate($product: ProductCreateInput!) {
        productCreate(product: $product) {
          product {
            id
            title
            variants(first: 1) {
              edges {
                node {
                  id
                }
              }
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `,
    {
      variables: {
        product: {
          title,
          descriptionHtml: description,
        },
      },
    }
  );

  const responseJson = await response.json();

  const product = responseJson.data.productCreate.product;

  const variantId = product.variants.edges[0].node.id;

  // STEP 2: Update Variant Price
  await admin.graphql(
    `#graphql
      mutation productVariantsBulkUpdate(
        $productId: ID!,
        $variants: [ProductVariantsBulkInput!]!
      ) {
        productVariantsBulkUpdate(
          productId: $productId,
          variants: $variants
        ) {
          productVariants {
            id
            price
          }
        }
      }
    `,
    {
      variables: {
        productId: product.id,
        variants: [
          {
            id: variantId,
            price: price.toString(),
          },
        ],
      },
    }
  );

  // STEP 3: Add Product Image
  await admin.graphql(
    `#graphql
      mutation productCreateMedia(
        $media: [CreateMediaInput!]!,
        $productId: ID!
      ) {
        productCreateMedia(media: $media, productId: $productId) {
          media {
            alt
            mediaContentType
            status
          }
          mediaUserErrors {
            field
            message
          }
        }
      }
    `,
    {
      variables: {
        productId: product.id,
        media: [
          {
            originalSource: image,
            mediaContentType: "IMAGE",
            alt: title,
          },
        ],
      },
    }
  );

  return {
    product,
  };
};

export default function ProductsPage() {
  const { products } = useLoaderData();

  const fetcher = useFetcher();

  const shopify = useAppBridge();

  const [loadingId, setLoadingId] = useState(null);

  useEffect(() => {
    if (fetcher.data?.product?.id) {
      shopify.toast.show("Product imported successfully");
      setLoadingId(null);
    }
  }, [fetcher.data, shopify]);

  return (
    <s-page heading="External Products">
      <s-section heading="Products from Fake Store API">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: "16px",
          }}
        >
          {products.map((product) => (
            <s-card key={product.id}>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                }}
              >
                <img
                  src={product.image}
                  alt={product.title}
                  style={{
                    width: "100%",
                    height: "220px",
                    objectFit: "contain",
                    borderRadius: "8px",
                  }}
                />

                <s-heading>{product.title}</s-heading>

                <s-badge>{product.category}</s-badge>

                <s-text>${product.price}</s-text>

                <s-paragraph>
                  {product.description.slice(0, 80)}...
                </s-paragraph>

                <s-text>
                  Rating {product.rating.rate} (
                  {product.rating.count} reviews)
                </s-text>

                <s-button
                  variant="primary"
                  {...(loadingId === product.id
                    ? { loading: true }
                    : {})}
                  onClick={() => {
                    setLoadingId(product.id);

                    fetcher.submit(
                      {
                        title: product.title,
                        price: product.price,
                        image: product.image,
                        description: product.description,
                      },
                      {
                        method: "POST",
                      }
                    );
                  }}
                >
                  Import Product
                </s-button>
              </div>
            </s-card>
          ))}
        </div>
      </s-section>
    </s-page>
  );
}