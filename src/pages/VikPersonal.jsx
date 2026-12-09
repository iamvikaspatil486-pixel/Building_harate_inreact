
import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

export default function VikPersonal() {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);

  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");

  const BUCKET = "personal-images";

  // Load images only after unlocking
  const loadImages = async () => {
    setLoading(true);

    try {
      const { data: { user } } =
        await supabase.auth.getUser();

      if (!user) throw new Error("Please login first");

      const { data, error } = await supabase
        .from("personal_images")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      const imageList = await Promise.all(
        data.map(async (item) => {
          const { data: signedData, error } =
            await supabase.storage
              .from(BUCKET)
              .createSignedUrl(item.storage_path, 3600);

          if (error) return null;

          return {
            ...item,
            imageUrl: signedData.signedUrl
          };
        })
      );

      setImages(imageList.filter(Boolean));

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Verify password using Supabase RPC
  const unlockGallery = async () => {
    if (!password.trim()) {
      setError("Enter your password");
      return;
    }

    setVerifying(true);
    setError("");

    try {
      const { data: { user }, error: authError } =
        await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Please login first");
      }

      const { data, error } = await supabase.rpc(
        "verify_vik_password",
        {
          p_number: 1,
          p_password: password
        }
      );

      if (error) throw error;

      if (data !== true) {
        throw new Error("Incorrect password");
      }

      setUnlocked(true);
      setShowPassword(false);
      setPassword("");

      await loadImages();

    } catch (err) {
      setError(err.message);
    } finally {
      setVerifying(false);
    }
  };

  // Select images
  const handleSelect = (e) => {
    setSelectedFiles(Array.from(e.target.files || []));
  };

  // Upload images
  const uploadImages = async () => {
    if (!selectedFiles.length) return;

    setUploading(true);

    try {
      const { data: { user } } =
        await supabase.auth.getUser();

      if (!user) throw new Error("Please login first");

      for (const file of selectedFiles) {
        if (!file.type.startsWith("image/")) continue;

        const filePath =
          `${user.id}/${crypto.randomUUID()}`;

        const { error: uploadError } =
          await supabase.storage
            .from(BUCKET)
            .upload(filePath, file, {
              contentType: file.type
            });

        if (uploadError) throw uploadError;

        const { error: dbError } = await supabase
          .from("personal_images")
          .insert({
            user_id: user.id,
            storage_path: filePath
          });

        if (dbError) {
          await supabase.storage
            .from(BUCKET)
            .remove([filePath]);

          throw dbError;
        }
      }

      setSelectedFiles([]);
      await loadImages();

    } catch (err) {
      alert(err.message);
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

  // Lock gallery
  const lockGallery = () => {
    setUnlocked(false);
    setImages([]);
    setSelectedFiles([]);
    setPassword("");
    setShowPassword(false);
  };

  return (
    <div className="min-h-screen bg-[#0b0b0d] text-white px-4 py-6">

      {/* Header */}
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-2xl font-bold">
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

      {/* Locked gallery */}
      {!unlocked ? (
        <div className="rounded-2xl bg-[#17171c]
          border border-[#292930] p-8 text-center mt-16">

          <div className="text-5xl mb-5">🔒</div>

          <h2 className="text-xl font-semibold">
            Your Private Collection
          </h2>

          <p className="text-sm text-gray-500 mt-2 mb-7">
            Your pictures are protected.
            Unlock to view your memories.
          </p>

          {!showPassword ? (
            <button
              onClick={() => {
                setShowPassword(true);
                setError("");
              }}
              className="w-full bg-white text-black
                rounded-xl py-3 font-semibold"
            >
              🔓 Show Pictures
            </button>
          ) : (
            <div className="space-y-4">

              <input
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") unlockGallery();
                }}
                className="w-full bg-[#25252c] border
                  border-[#38383f] rounded-xl p-4
                  text-white outline-none"
              />

              {error && (
                <p className="text-sm text-red-400">
                  {error}
                </p>
              )}

              <button
                onClick={unlockGallery}
                disabled={verifying}
                className="w-full bg-white text-black
                  rounded-xl py-3 font-semibold
                  disabled:opacity-50"
              >
                {verifying ? "Checking..." : "Unlock Gallery"}
              </button>

              <button
                onClick={() => {
                  setShowPassword(false);
                  setPassword("");
                  setError("");
                }}
                className="text-gray-400 text-sm"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Unlocked header */}
          <div className="flex justify-between items-center mb-6">
            <div>
              <h2 className="text-lg font-semibold">
                My Collection
              </h2>
              <p className="text-xs text-gray-500">
                {images.length} photos
              </p>
            </div>

            <button
              onClick={lockGallery}
              className="bg-[#24242b] px-4 py-2
                rounded-xl text-sm"
            >
              🔒 Lock
            </button>
          </div>

          {/* Upload section */}
          <div className="rounded-2xl bg-[#17171c]
            border border-[#292930] p-5 mb-7">

            <h2 className="font-semibold mb-4">
              📸 Add memories
            </h2>

            <label className="block w-full border
              border-dashed border-gray-600 rounded-xl
              p-5 text-center cursor-pointer">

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
                    rounded-xl py-3 font-semibold"
                >
                  {uploading
                    ? "Uploading..."
                    : "Save to vikPersonal"}
                </button>
              </div>
            )}
          </div>

          {/* Gallery */}
          {loading ? (
            <p className="text-center text-gray-500 py-10">
              Loading pictures...
            </p>
          ) : images.length === 0 ? (
            <div className="text-center py-16 text-gray-500">
              <div className="text-5xl mb-4">🖼️</div>
              <p>No photos yet</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {images.map((image) => (
                <div
                  key={image.id}
                  className="relative aspect-square
                    rounded-xl overflow-hidden
                    bg-[#202027]"
                >
                  <img
                    src={image.imageUrl}
                    alt="Personal memory"
                    className="w-full h-full object-cover"
                  />

                  <button
                    onClick={() => deleteImage(image)}
                    className="absolute top-2 right-2
                      bg-black/70 rounded-full
                      w-8 h-8 text-white"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <div className="text-center text-xs text-gray-600 mt-10">
        Made for your memories • vikPersonal
      </div>

    </div>
  );
}

