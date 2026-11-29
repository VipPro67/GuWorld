package gamefx

import "testing"

// RefineSessionTimeScale: mỗi cấp Chân Ý Luyện Đạo giảm 2.5% tổng thời gian
// phiên, trần 20% (đạt tại cấp 8), không âm sàn dưới 0.5.
func TestRefineSessionTimeScale(t *testing.T) {
	cases := []struct {
		realm int
		want  float64
	}{
		{0, 1.0},   // Ordinary — giữ nguyên
		{2, 0.95},  // Master
		{4, 0.90},  // Grandmaster
		{6, 0.85},  // Great Grandmaster
		{8, 0.80},  // Supreme Grandmaster — trần −20%
		{10, 0.80}, // vượt trần vẫn kẹp tại cap
	}
	for _, c := range cases {
		if got := RefineSessionTimeScale(c.realm); got != c.want {
			t.Errorf("RefineSessionTimeScale(%d) = %v, want %v", c.realm, got, c.want)
		}
	}
}
