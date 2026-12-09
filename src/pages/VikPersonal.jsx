
import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

export default function VikPersonal() {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);

  const BUCKET = "personal-images";

  // Load personal images
  const loadImages = async () => {
    setLoading(true);

    const { data: { user }, error: authError } =
      await supabase.auth.getUser();

    if (authError || !user) {
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from("personal_images")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      console.error(error);
      setLoading(false);
      return;
    }

    const imageList = await Promise.all(
      data.map(async (item) => {
        const { data: signedData } = await supabase.storage
          .from(BUCKET)
          .createSignedUrl(item.storage_path, 3600);

        return {
          ...item,
          imageUrl: signedData?.signedUrl
        };
      })
    );

    setImages(imageList.filter(img => img.imageUrl));
    setLoading(false);
  };

  useEffect(() => {
    loadImages();
  }, []);

  // Select images
  const handleSelect = (e) => {
    setSelectedFiles(Array.from(e.target.files || []));
  };

  // Upload images
  const uploadImages = async () => {
    if (!selectedFiles.length) return;

    setUploading(true);

    try {
      const { data: { user }, error: authError } =
        await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Please login first");
      }

      for (const file of selectedFiles) {
        if (!file.type.startsWith("image/")) continue;

        const filePath = `${user.id}/${crypto.randomUUID()}`;

        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(filePath, file, {
            contentType: file.type,
            upsert: false
          });

        if (uploadError) throw uploadError;

        const { error: dbError } = await supabase
          .from("personal_images")
          .insert({
            user_id: user.id,
            storage_path: filePath
          });

        if (dbError) {
          await supabase.storage.from(BUCKET).remove([filePath]);
          throw dbError;
        }
      }

      setSelectedFiles([]);
      await loadImages();

    } catch (error) {
      alert(error.message);
    } finally {
      setUploading(false);
    }
  };

  // Delete image
  const deleteImage = async (image) => {
    if (!window.confirm("Delete this image?")) return;

    const { error: storageError } = await supabase.storage
      .from(BUCKET)
      .remove([image.storage_path]);

    if (storageError) {
      alert(storageError.message);
      return;
    }

    const { error } = await supabase
      .from("personal_images")
      .delete()
      .eq("id", image.id);

    if (error) {
      alert(error.message);
      return;
    }

    await loadImages();
  };

  return (
    <div className="min-h-screen bg-[#0b0b0d] text-white px-4 py-6">

      {/* Header */}
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            vikPersonal
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Your private space.
          </p>
        </div>

        <div className="w-11 h-11 rounded-full bg-[#24242b]
          flex items-center justify-center">
          <span className="font-bold text-lg">V</span>
        </div>
      </div>

      {/* Upload section */}
      <div className="rounded-2xl bg-[#17171c] border border-[#292930]
        p-5 mb-7">

        <div className="flex items-center gap-3 mb-4">
          <div className="bg-[#282831] p-3 rounded-xl">
            <span className="text-xl">📸</span>
          </div>

          <div>
            <h2 className="font-semibold">Add memories</h2>
            <p className="text-xs text-gray-500">
              Choose photos from your gallery
            </p>
          </div>
        </div>

        <label className="block w-full border border-dashed
          border-gray-600 rounded-xl p-5 text-center
          cursor-pointer hover:bg-[#222229]">

          <input
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handleSelect}
          />

          <span className="text-sm text-gray-300">
            + Select images from gallery
          </span>
        </label>

        {selectedFiles.length > 0 && (
          <div className="mt-4">
            <p className="text-sm text-gray-400 mb-3">
              {selectedFiles.length} images selected
            </p>

            <button
              onClick={uploadImages}
              disabled={uploading}
              className="w-full bg-white text-black
                rounded-xl py-3 font-semibold
                disabled:opacity-50"
            >
              {uploading ? "Uploading..." : "Save to vikPersonal"}
            </button>
          </div>
        )}
      </div>

      {/* Gallery heading */}
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-lg font-semibold">My Collection</h2>
        <span className="text-xs text-gray-500">
          {images.length} photos
        </span>
      </div>

      {/* Gallery */}
      {loading ? (
        <p className="text-center text-gray-500 py-10">
          Loading your photos...
        </p>
      ) : images.length === 0 ? (
        <div className="text-center py-16 text-gray-500">
          <div className="text-5xl mb-4">🖼️</div>
          <p>No photos yet</p>
          <p className="text-xs mt-2">
            Your saved images will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {images.map((image) => (
            <div
              key={image.id}
              className="relative aspect-square rounded-xl
                overflow-hidden bg-[#202027] group"
            >
              <img
                src={image.imageUrl}
                alt="Personal memory"
                className="w-full h-full object-cover"
              />

              <button
                onClick={() => deleteImage(image)}
                className="absolute top-2 right-2 bg-black/70
                  rounded-full w-8 h-8 text-white"
                aria-label="Delete image"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="text-center text-xs text-gray-600 mt-10">
        Made for your memories • vikPersonal
      </div>

    </div>
  );
}

