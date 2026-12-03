import os
from pathlib import Path
import duckdb
import streamlit as st
st.set_page_config(page_title="Cyberneum Intelligence",layout="wide")
st.title("Cyberneum Intelligence")
st.caption("Local sample data only — not live customer or retailer metrics.")
root=Path(os.environ.get("CYBERNEUM_WORKDIR",str(Path(__file__).resolve().parent/"runtime")))
path=root/"analytics.duckdb"
if not path.exists():
    st.info("Run master_controller.py first.")
    st.stop()
try:
    with duckdb.connect(str(path),read_only=True) as db:
        runs=db.execute("SELECT DISTINCT run_id FROM sample_prices ORDER BY run_id").fetchall()
        run=st.selectbox("Sample run",[r[0] for r in runs])
        df=db.execute("SELECT product,merchant,regular_halalas/100.0 AS regular_sar,price_halalas/100.0 AS price_sar,(regular_halalas-price_halalas)/100.0 AS difference_sar FROM sample_prices WHERE run_id=? ORDER BY difference_sar DESC",[run]).df()
    st.metric("Sample observations",len(df))
    st.dataframe(df,hide_index=True)
    st.bar_chart(df.set_index("product")["difference_sar"])
    st.download_button("Export for Power BI",df.to_csv(index=False),"sample_analytics.csv","text/csv")
except Exception as e:
    st.error("Database unavailable; wait for controller to finish: "+str(e))
