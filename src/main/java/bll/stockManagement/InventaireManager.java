/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package bll.stockManagement;

import bll.bllBase;
import bll.configManagement.familleManagement;
import bll.entity.EntityData;
import bll.teller.tellerManagement;
import bll.userManagement.privilege;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TInventaire;
import dal.TInventaireFamille;
import dal.TTypeStock;
import dal.TUser;
import dal.dataManager;
import dal.jconnexion;
import java.io.File;
import java.io.FileWriter;
import java.sql.ResultSetMetaData;
import java.util.Date;
import java.util.*;
import javax.persistence.CacheRetrieveMode;
import org.hibernate.jpa.QueryHints;
import org.json.JSONArray;
import org.json.JSONObject;
import toolkits.filesmanagers.FilesType.CsvFiles;
import toolkits.parameters.commonparameter;
import toolkits.utils.date;
import toolkits.utils.jdom;
import toolkits.utils.logger;

/**
 *
 * @author AKOUAME
 */
public class InventaireManager extends bllBase {

    /*
     * TInventaire OInventaire = new TInventaire(); TInventaireFamille OTInventaireFamille = new TInventaireFamille();
     */
    public InventaireManager(dataManager OdataManager) {
        this.setOdataManager(OdataManager);
        this.checkDatamanager();
    }

    public InventaireManager(dataManager odataManager, TUser oTUser) {
        this.setOTUser(oTUser);
        this.setOdataManager(odataManager);
        this.checkDatamanager();
    }

    // fonction pour créer un inventaire
    public TInventaire createInventaire(String str_NAME, String str_DESCRIPTION, String str_TYPE) {
        Date today = new Date();
        TInventaire OInventaire = new TInventaire();
        try {
            OInventaire.setLgINVENTAIREID(this.getKey().getComplexId());
            OInventaire.setStrNAME(str_NAME);
            OInventaire.setStrDESCRIPTION(str_DESCRIPTION);
            OInventaire.setLgUSERID(this.getOTUser());
            OInventaire.setStrTYPE(str_TYPE.toLowerCase());
            OInventaire.setStrSTATUT(commonparameter.statut_enable);
            OInventaire.setDtCREATED(today);
            OInventaire.setDtUPDATED(today);
            if (this.persiste(OInventaire)) {
                this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES"));
            } else {
                this.buildErrorTraceMessage("Echec de création de l'inventaire");
            }

            return OInventaire;
        } catch (Exception e) {

            this.buildErrorTraceMessage("Echec de création de l'inventaire");
            new logger().OCategory.info(this.getDetailmessage());
            return null;
        }
    }
    // fin fonction pour créer un inventaire

    // fonction pour supprimer un inventaire
    public boolean deleteInventaire(String lg_INVENTAIRE_ID) {
        boolean result = false;
        TInventaire OInventaire = null;
        String query = "";
        long count = 0;

        OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
        if (OInventaire != null) {
            query = " CALL `proc_delete_inventory`('" + OInventaire.getLgINVENTAIREID() + "','"
                    + OInventaire.getStrSTATUT() + "','" + commonparameter.statut_delete + "','"
                    + OInventaire.getLgUSERID().getLgUSERID() + "')";
        }
        try {
            Object resultat = this.getOdataManager().getEm().createNativeQuery(query).getSingleResult();
            count = Long.valueOf(String.valueOf(resultat));
            new logger().OCategory.info(count);
            result = true;
            this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES"));
        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de suppression de l'inventaire");

        }
        return result;
    }
    // fin fonction pour supprimer un inventaire

    // fonction pour supprimer un article d'un inventaire
    public boolean deleteInventaireFamille(String lg_INVENTAIRE_FAMILLE_ID) {
        boolean result = false;
        try {
            TInventaireFamille OTInventaireFamille = this.getOdataManager().getEm().find(TInventaireFamille.class,
                    lg_INVENTAIRE_FAMILLE_ID);
            this.delete(OTInventaireFamille);
            result = true;
            this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES"));
        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de suppression de l'article de l'inventaire");
        }
        return result;
    }

    public boolean deleteInventaireFamille(String lg_INVENTAIRE_ID, String lg_FAMILLE_ID) {
        boolean result = false;
        try {
            TInventaire OTInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
            TFamille OTFamille = new familleManagement(this.getOdataManager()).getTFamille(lg_FAMILLE_ID);
            TInventaireFamille OTInventaireFamille = (TInventaireFamille) this.getOdataManager().getEm().createQuery(
                    "SELECT t FROM TInventaireFamille t WHERE t.lgFAMILLEID.lgFAMILLEID LIKE ?1 AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?2")
                    .setParameter(1, lg_FAMILLE_ID).setParameter(2, lg_INVENTAIRE_ID).getSingleResult();
            if (this.delete(OTInventaireFamille)) {
                result = true;
                this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES"));
            } else {
                this.buildErrorTraceMessage("Echec de suppression");
            }
        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de suppression de l'article de l'inventaire");
        }
        return result;
    }
    // fin fonction pour supprimer un article d'un inventaire

    // ajouter des produits a inventaire famille
    public boolean createInventaireFamilleBis(String lg_INVENTAIRE_ID, String liste_famille, boolean bool_INVENTAIRE) {
        boolean result = false;
        familleManagement OfamilleManagement = new familleManagement(this.getOdataManager(), this.getOTUser());
        int i = 0;

        try {
            TInventaire OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
            new logger().OCategory.info("date inventaire " + OInventaire.getDtCREATED());

            String[] TabIdFamille = liste_famille.split(",");
            for (int j = 0; j < TabIdFamille.length; j++) {
                TFamille OTFamille = OfamilleManagement.getTFamille(TabIdFamille[j]);
                if (this.createInventaireFamille(OInventaire, OTFamille.getLgFAMILLEID(), bool_INVENTAIRE)) {
                    i++;
                }
            }
            new logger().OCategory.info("Valeur i " + i + " Taille liste id " + TabIdFamille.length);
            if (i == TabIdFamille.length) {
                result = true;
                this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES"));
            }

        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de d'ajout des articles sélectionnés à l'inventaire");
        }
        return result;
    }

    public boolean createInventaireFamille(String lg_INVENTAIRE_ID, String lg_FAMILLE_ID, boolean bool_INVENTAIRE) {
        boolean result = false;
        try {
            TInventaire OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
            new logger().OCategory.info("date inventaire " + OInventaire.getDtCREATED());

            // TFamille OTFamille = OfamilleManagement.getTFamille(lg_FAMILLE_ID);
            result = this.createInventaireFamille(OInventaire, lg_FAMILLE_ID, bool_INVENTAIRE);

        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de d'ajout de l'article à l'inventaire");
        }
        return result;
    }

    // recuperation de l'article dans un inventaire
    public TInventaireFamille getTInventaireFamille(String lg_INVENTAIRE_ID, String lg_FAMILLE_ID) {
        TInventaireFamille OTInventaireFamille = null;
        try {
            OTInventaireFamille = (TInventaireFamille) this.getOdataManager().getEm().createQuery(
                    "SELECT t FROM TInventaireFamille t WHERE t.lgINVENTAIREID.lgINVENTAIREID = ?1 AND t.lgFAMILLEID.lgFAMILLEID = ?2 AND t.strSTATUT = ?3")
                    .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_FAMILLE_ID)
                    .setParameter(3, commonparameter.statut_enable).getSingleResult();
        } catch (Exception e) {
            e.printStackTrace();
        }
        return OTInventaireFamille;
    }
    // fin recuperation de l'article dans un inventaire

    // ajout d'un produit un inventaire unitaire
    /*
     * public boolean updateInventaireUnitaireFamille(String lg_INVENTAIRE_ID, String lg_FAMILLE_ID, boolean
     * bool_INVENTAIRE) { boolean result = false; TInventaireFamille OTInventaireFamille = null; try {
     * OTInventaireFamille = this.getTInventaireFamille(lg_INVENTAIRE_ID, lg_FAMILLE_ID); if (OTInventaireFamille ==
     * null) { this.buildErrorTraceMessage("Echec de l'opération"); return result; }
     * OTInventaireFamille.setBoolINVENTAIRE(bool_INVENTAIRE); if (this.persiste(OTInventaireFamille)) { result = true;
     * this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES")); } else {
     * this.buildErrorTraceMessage("Echec de l'opération"); } } catch (Exception e) { e.printStackTrace();
     * this.buildErrorTraceMessage("Echec de l'opération"); } return result; }
     */
    // fin ajout d'un produit un inventaire unitaire
    public boolean createInventaireFamille(TInventaire OInventaire, String lg_FAMILLE_ID, boolean bool_INVENTAIRE) {
        boolean result = false;
        tellerManagement OtellerManagement = new tellerManagement(this.getOdataManager(), this.getOTUser());
        familleManagement OfamilleManagement = new familleManagement(this.getOdataManager(), this.getOTUser());
        try {

            TFamille OTFamille = OfamilleManagement.getTFamille(lg_FAMILLE_ID);
            TFamilleStock OTFamilleStock = OtellerManagement.getTProductItemStock(OTFamille.getLgFAMILLEID());
            TInventaireFamille OTInventaireFamille = new TInventaireFamille();
            // OTInventaireFamille.setLgINVENTAIREFAMILLEID(this.getKey().getComplexId());
            OTInventaireFamille.setLgFAMILLEID(OTFamille);
            OTInventaireFamille.setLgINVENTAIREID(OInventaire);
            OTInventaireFamille.setIntNUMBER(OTFamilleStock.getIntNUMBERAVAILABLE());
            OTInventaireFamille.setIntNUMBERINIT(OTFamilleStock.getIntNUMBERAVAILABLE());
            OTInventaireFamille.setBoolINVENTAIRE(bool_INVENTAIRE);
            OTInventaireFamille.setStrSTATUT(commonparameter.statut_enable);
            OTInventaireFamille.setDtCREATED(new Date());
            this.persiste(OTInventaireFamille);
            result = true;
            this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES"));
        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de d'ajout de l'article à l'inventaire");
        }
        return result;
    }

    public boolean createInventaireFamille(String lg_INVENTAIRE_ID, List<TFamille> lst, boolean bool_INVENTAIRE) {
        boolean result = false;
        int i = 0;
        List<TFamille> lstTFamille = new ArrayList<>();
        try {
            lstTFamille = lst;
            // new logger().OCategory.info("lstTFamille size dans createInventaireFamille " + lstTFamille.size() + "
            // lg_INVENTAIRE_ID " + lg_INVENTAIRE_ID);
            for (TFamille OTFamille : lstTFamille) {
                if (this.createInventaireFamille(lg_INVENTAIRE_ID, OTFamille.getLgFAMILLEID(), bool_INVENTAIRE)) {
                    i++;
                }
            }
            // new logger().OCategory.info("lstTFamille out " + lstTFamille.size() + " i " + i);
            if (i == lstTFamille.size()) {
                this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES"));
                result = true;
            } else {
                this.buildErrorTraceMessage("Echec d'ajout des produits à l'inventaire");
            }
        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de création de l'inventaire");
        }
        return result;
    }

    public boolean createInventaireFamille(TInventaire OTInventaire, List<TFamille> lst, boolean bool_INVENTAIRE) {
        boolean result = false;
        int i = 0;
        List<TFamille> lstTFamille = new ArrayList<>();
        try {
            lstTFamille = lst;
            // new logger().OCategory.info("lstTFamille size dans createInventaireFamille " + lstTFamille.size() + "
            // lg_INVENTAIRE_ID " + lg_INVENTAIRE_ID);
            for (TFamille OTFamille : lstTFamille) {
                if (this.createInventaireFamille(OTInventaire, OTFamille.getLgFAMILLEID(), bool_INVENTAIRE)) {
                    i++;
                }
            }
            new logger().OCategory.info("lstTFamille out " + lstTFamille.size() + " i " + i);
            if (i > 0) {
                if (i == lstTFamille.size()) {
                    this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES"));
                    result = true;
                } else {
                    this.buildErrorTraceMessage(
                            i + "/" + lstTFamille.size() + " ont été pris en compte pour cet inventaire");
                }
            } else {
                this.delete(OTInventaire);
                this.buildErrorTraceMessage("Echec d'ajout des produits à l'inventaire");
            }

        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de création de l'inventaire");
        }
        return result;
    }
    // fin ajouter des produits a inventaire famille

    // ajouter des produits a inventaire famille
    // public boolean updateInventaireFamille(String lg_INVENTAIRE_FAMILLE_ID, String lg_INVENTAIRE_ID, String
    // lg_FAMILLE_ID,
    // String int_CIP, String str_DESCRIPTION, String lg_ZONE_GEO_ID, String lg_FAMILLEARTICLE_ID, int int_PRICE, int
    // int_NUMBER, int int_QTE_REAPPROVISIONNEMENT) {
    public boolean updateInventaireFamille(String lg_INVENTAIRE_FAMILLE_ID, String lg_INVENTAIRE_ID,
            String lg_FAMILLE_ID, String int_CIP, String str_DESCRIPTION, String lg_ZONE_GEO_ID,
            String lg_FAMILLEARTICLE_ID, String lg_GROSSISTE_ID, int int_PRICE, int int_NUMBER) {

        boolean result = false;
        // familleManagement OfamilleManagement = new familleManagement(this.getOdataManager(), this.getOTUser());
        // grossisteManagement OgrossisteManagement = new grossisteManagement(this.getOdataManager());
        try {
            TInventaireFamille OTInventaireFamille = this.getOdataManager().getEm().find(TInventaireFamille.class,
                    Long.valueOf(lg_INVENTAIRE_FAMILLE_ID));
            // TInventaire OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);

            // TFamille OTFamille = OfamilleManagement.getTFamille(lg_FAMILLE_ID);
            // OTInventaireFamille.setLgFAMILLEID(OTFamille);
            // OTInventaireFamille.setLgINVENTAIREID(OInventaire);
            OTInventaireFamille.setIntNUMBER(int_NUMBER);

            OTInventaireFamille.setDtUPDATED(new Date());
            this.persiste(OTInventaireFamille);
            result = true;
            this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES"));
        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de mise à jour de l'inventaire");
        }
        return result;
    }
    // fin ajouter des produits a inventaire famille

    // Liste des articles d'un inventaire
    public List<TInventaireFamille> listTFamilleByInventaire(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, boolean boolINVENTAIRE) {

        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();
        TInventaire OInventaire = null;
        try {

            if (search_value.equalsIgnoreCase("") || search_value == null) {
                search_value = "%%";
            }

            if (!lg_INVENTAIRE_ID.equalsIgnoreCase("%%")) {
                OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT t FROM TInventaireFamille t, TFamilleGrossiste g WHERE g.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR g.strCODEARTICLE LIKE ?6 OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 ORDER BY t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE ASC, t.lgFAMILLEID.strDESCRIPTION")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE).getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("emplacement")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT t FROM TInventaireFamille t, TFamilleGrossiste g WHERE g.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR g.strCODEARTICLE LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6  OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 GROUP BY t.lgFAMILLEID.lgFAMILLEID ORDER BY t.lgFAMILLEID.lgZONEGEOID.strCODE , t.lgFAMILLEID.strDESCRIPTION")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE).getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("grossiste")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT t FROM TInventaireFamille t, TFamilleGrossiste g WHERE g.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR g.strCODEARTICLE LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 GROUP BY t.lgFAMILLEID.lgFAMILLEID ORDER BY t.lgFAMILLEID.lgGROSSISTEID.strCODE ASC, t.lgFAMILLEID.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE).getResultList();
                } else {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT t FROM TInventaireFamille t, TFamilleGrossiste g WHERE g.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR g.strCODEARTICLE LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 GROUP BY t.lgFAMILLEID.lgFAMILLEID ORDER BY t.lgFAMILLEID.lgZONEGEOID.strCODE , t.lgFAMILLEID.strDESCRIPTION")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE).getResultList();

                }
            } else {
                /*
                 * lstTInventaireFamille = this.getOdataManager().getEm().
                 * createQuery("SELECT t FROM TInventaireFamille t, TFamilleGrossiste g WHERE g.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.strDESCRIPTION LIKE ?5 OR t.intCIP LIKE ?6 OR g.strCODEARTICLE LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6) AND t.boolINVENTAIRE = ?8 GROUP BY t.lgFAMILLEID.lgFAMILLEID ORDER BY t.strDESCRIPTION ASC"
                 * ) .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID).setParameter(3,
                 * lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID).setParameter(5, search_value +
                 * "%").setParameter(6, search_value + "%").setParameter(8, boolINVENTAIRE).getResultList();
                 */
                lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                        "SELECT t FROM TInventaireFamille t, TFamille g WHERE t.lgINVENTAIREID.lgINVENTAIREID =?1  AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?3 AND g.lgZONEGEOID.lgZONEGEOID  LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strLIBELLE LIKE ?5  OR g.intEAN13 LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE 5 ) AND t.boolINVENTAIRE = ?6  ORDER BY g.strNAME ASC ")
                        .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                        .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                        .setParameter(5, search_value + "%").setParameter(6, search_value + "%")
                        .setParameter(8, boolINVENTAIRE).getResultList();

            }
            // new logger().OCategory.info("Taille liste " + lstTInventaireFamille.size());

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lstTInventaireFamille;
    }

    public List<TInventaireFamille> listTFamilleByInventaire(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID) {

        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();
        TInventaire OInventaire = null;
        try {

            if (search_value.equalsIgnoreCase("") || search_value == null) {
                search_value = "%%";
            }

            if (!lg_INVENTAIRE_ID.equalsIgnoreCase("%%")) {
                OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {

                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT t FROM TInventaireFamille t WHERE t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strNAME LIKE ?5 OR t.lgFAMILLEID.intCIP LIKE ?5 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strLIBELLE LIKE ?5 ) ORDER BY t.lgFAMILLEID.lgZONEGEOID.strCODE ASC, t.lgFAMILLEID.strDESCRIPTION  ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(6, search_value + "%").getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("emplacement")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT t FROM TInventaireFamille t WHERE t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?5 OR t.lgFAMILLEID.intCIP LIKE ?6) ORDER BY t.lgFAMILLEID.lgZONEGEOID.strCODE ")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(6, search_value + "%").getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("fabriquant")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT t FROM TInventaireFamille t WHERE t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.strDESCRIPTION LIKE ?5 OR t.intCIP LIKE ?6) ORDER BY t.lgFABRIQUANTID.strNAME ASC, t.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(6, search_value + "%").getResultList();
                } else {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT t FROM TInventaireFamille t WHERE t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?5 OR t.lgFAMILLEID.intCIP LIKE ?6) ORDER BY t.lgFAMILLEID.lgZONEGEOID.strCODE ASC, t.lgFAMILLEID.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(6, search_value + "%").getResultList();
                }
            } else {
                lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                        "SELECT t FROM TInventaireFamille t WHERE t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?5 OR t.lgFAMILLEID.intCIP LIKE ?6) ORDER BY t.lgFAMILLEID.lgZONEGEOID.strCODE ASC, t.lgFAMILLEID.strDESCRIPTION ASC")
                        .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                        .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                        .setParameter(5, search_value + "%").setParameter(6, search_value + "%").getResultList();
            }
            // new logger().OCategory.info("Taille liste " + lstTInventaireFamille.size());

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lstTInventaireFamille;
    }

    public List<TInventaireFamille> listTFamilleByInventaire(String search_value, String lg_INVENTAIRE_ID) {

        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();

        try {

            if (search_value.equalsIgnoreCase("") || search_value == null) {
                search_value = "%%";
            }

            new logger().OCategory.info("search_value  " + search_value
                    + " dans la fonction listTFamilleByInventaire lg_INVENTAIRE_ID " + lg_INVENTAIRE_ID);
            lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                    "SELECT t FROM TInventaireFamille t WHERE t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND (t.lgFAMILLEID.strNAME LIKE ?5 OR t.lgFAMILLEID.intCIP LIKE ?6) ORDER BY t.lgFAMILLEID.strDESCRIPTION ASC")
                    .setParameter(1, lg_INVENTAIRE_ID).setParameter(5, "%" + search_value + "%")
                    .setParameter(6, "%" + search_value + "%").getResultList();
            new logger().OCategory.info("Taille liste " + lstTInventaireFamille.size());
            for (TInventaireFamille OTInventaireFamille : lstTInventaireFamille) {
                this.refresh(OTInventaireFamille);
                new logger().OCategory.info("Famille " + OTInventaireFamille.getLgFAMILLEID().getStrDESCRIPTION());
            }

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lstTInventaireFamille;
    }
    // fin Liste des articles d'un inventaire

    // liste des inventaires
    public List<TInventaire> listInventaire(String lg_INVENTAIRE_ID, String str_STATUT) {

        List<TInventaire> lstTInventaire = new ArrayList<>();
        privilege Oprivilege = new privilege(this.getOdataManager(), this.getOTUser());
        String lg_EMPLACEMENT_ID = "";
        try {
            if (str_STATUT.equalsIgnoreCase("") || str_STATUT == null) {
                str_STATUT = commonparameter.statut_enable;
            }

            lg_EMPLACEMENT_ID = this.getOTUser().getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            lstTInventaire = this.getOdataManager().getEm().createQuery(
                    "SELECT t FROM TInventaire t WHERE t.lgINVENTAIREID LIKE ?1 AND t.strSTATUT LIKE ?2 AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?3 ORDER BY t.dtCREATED DESC")
                    .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, str_STATUT).setParameter(3, lg_EMPLACEMENT_ID)
                    .getResultList();

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lstTInventaire;
    }

    /**
     * Condition commune au comptage et a la page ci-dessous, pour qu'ils ne puissent pas diverger.
     */
    private String clauseListeInventaires(String str_STATUT, String zone, String recherche) {
        StringBuilder jpql = new StringBuilder(" WHERE t.lgEMPLACEMENTID.lgEMPLACEMENTID = :empl");
        if (str_STATUT == null || str_STATUT.trim().isEmpty()) {
            jpql.append(" AND t.strSTATUT IN (:enable, :closed)");
        } else {
            jpql.append(" AND t.strSTATUT = :statut");
        }
        if ("reserve".equalsIgnoreCase(zone)) {
            jpql.append(" AND LOWER(t.strTYPE) = 'reserve'");
        } else if ("rayon".equalsIgnoreCase(zone)) {
            // Tout ce qui n'est pas un inventaire de reserve releve du rayon, type non renseigne compris.
            jpql.append(" AND (t.strTYPE IS NULL OR LOWER(t.strTYPE) <> 'reserve')");
        }
        if (recherche != null && !recherche.trim().isEmpty()) {
            jpql.append(" AND (LOWER(t.strNAME) LIKE :recherche OR LOWER(t.strDESCRIPTION) LIKE :recherche)");
        }
        return jpql.toString();
    }

    private void poserParametresListe(javax.persistence.Query q, String str_STATUT, String recherche) {
        q.setParameter("empl", this.getOTUser().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        if (str_STATUT == null || str_STATUT.trim().isEmpty()) {
            q.setParameter("enable", commonparameter.statut_enable);
            q.setParameter("closed", commonparameter.statut_is_Closed);
        } else {
            q.setParameter("statut", str_STATUT);
        }
        if (recherche != null && !recherche.trim().isEmpty()) {
            q.setParameter("recherche", "%" + recherche.trim().toLowerCase() + "%");
        }
    }

    /**
     * Nombre d'inventaires correspondant aux filtres, compte PAR LA BASE.
     *
     * <p>
     * Les methodes listInventaire() historiques ramenent la totalite des inventaires de l'emplacement, la pagination
     * etant faite ensuite en memoire. Ce couple comptage / page est ajoute A COTE, sans les modifier, pour que l'ecran
     * ne charge plus que la page qu'il affiche.
     */
    public long countInventaires(String str_STATUT, String zone, String recherche) {
        try {
            javax.persistence.Query q = this.getOdataManager().getEm().createQuery(
                    "SELECT COUNT(t) FROM TInventaire t" + clauseListeInventaires(str_STATUT, zone, recherche));
            poserParametresListe(q, str_STATUT, recherche);
            Object r = q.getSingleResult();
            return r == null ? 0L : ((Number) r).longValue();
        } catch (Exception e) {
            e.printStackTrace();
            return 0L;
        }
    }

    /** Page d'inventaires correspondant aux filtres, du plus recent au plus ancien. */
    public List<TInventaire> listInventairesPagines(String str_STATUT, String zone, String recherche, int start,
            int limit) {
        try {
            javax.persistence.Query q = this.getOdataManager().getEm().createQuery("SELECT t FROM TInventaire t"
                    + clauseListeInventaires(str_STATUT, zone, recherche) + " ORDER BY t.dtCREATED DESC");
            poserParametresListe(q, str_STATUT, recherche);
            if (start > 0) {
                q.setFirstResult(start);
            }
            if (limit > 0) {
                q.setMaxResults(limit);
            }
            return q.getResultList();
        } catch (Exception e) {
            e.printStackTrace();
            return new ArrayList<>();
        }
    }

    /**
     * Liste des inventaires restreinte a une ZONE : 'reserve' pour les inventaires de reserve, 'rayon' pour tous les
     * autres.
     *
     * <p>
     * Methode distincte des deux listInventaire() existantes, qui restent inchangees : l'ecran ne l'emprunte que
     * lorsque le filtre de zone est renseigne.
     *
     * @param str_STATUT
     *            statut recherche, vide pour "en cours et clotures"
     * @param zone
     *            'reserve' ou 'rayon' ; toute autre valeur ne filtre rien
     */
    public List<TInventaire> listInventaireParZone(String lg_INVENTAIRE_ID, String str_STATUT, String zone) {

        List<TInventaire> lstTInventaire = new ArrayList<>();
        try {
            String lg_EMPLACEMENT_ID = this.getOTUser().getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            boolean tousStatuts = (str_STATUT == null || str_STATUT.trim().isEmpty());
            boolean reserve = "reserve".equalsIgnoreCase(zone);
            boolean rayon = "rayon".equalsIgnoreCase(zone);

            StringBuilder jpql = new StringBuilder("SELECT t FROM TInventaire t WHERE t.lgINVENTAIREID LIKE ?1"
                    + " AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2");
            if (tousStatuts) {
                jpql.append(" AND (t.strSTATUT LIKE ?3 OR t.strSTATUT LIKE ?4)");
            } else {
                jpql.append(" AND t.strSTATUT LIKE ?3");
            }
            if (reserve) {
                jpql.append(" AND LOWER(t.strTYPE) = 'reserve'");
            } else if (rayon) {
                // Tout ce qui n'est pas un inventaire de reserve releve du rayon, y compris les
                // inventaires dont le type n'est pas renseigne.
                jpql.append(" AND (t.strTYPE IS NULL OR LOWER(t.strTYPE) <> 'reserve')");
            }
            jpql.append(" ORDER BY t.dtCREATED DESC");

            javax.persistence.Query q = this.getOdataManager().getEm().createQuery(jpql.toString());
            q.setParameter(1, lg_INVENTAIRE_ID);
            q.setParameter(2, lg_EMPLACEMENT_ID);
            if (tousStatuts) {
                q.setParameter(3, commonparameter.statut_enable);
                q.setParameter(4, commonparameter.statut_is_Closed);
            } else {
                q.setParameter(3, str_STATUT);
            }
            lstTInventaire = q.getResultList();

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lstTInventaire;
    }

    public List<TInventaire> listInventaire(String lg_INVENTAIRE_ID) {

        List<TInventaire> lstTInventaire = new ArrayList<>();
        privilege Oprivilege = new privilege(this.getOdataManager(), this.getOTUser());
        String lg_EMPLACEMENT_ID = "";

        try {

            lg_EMPLACEMENT_ID = this.getOTUser().getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            lstTInventaire = this.getOdataManager().getEm().createQuery(
                    "SELECT t FROM TInventaire t WHERE t.lgINVENTAIREID LIKE ?1 AND (t.strSTATUT LIKE ?2 OR t.strSTATUT LIKE ?3) AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?4 ORDER BY t.dtCREATED DESC")
                    .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, commonparameter.statut_enable)
                    .setParameter(3, commonparameter.statut_is_Closed).setParameter(4, lg_EMPLACEMENT_ID)
                    .getResultList();

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lstTInventaire;
    }

    // fin liste des inventaires
    // verifie si un article existe deja dans un inventaire
    public boolean isExistArticleInventaire(String lg_INVENTAIRE_ID, String lg_FAMILLE_ID) {
        boolean result = false;
        try {
            TInventaire OTInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
            TFamille OTFamille = new familleManagement(this.getOdataManager()).getTFamille(lg_FAMILLE_ID);
            TInventaireFamille OTInventaireFamille = (TInventaireFamille) this.getOdataManager().getEm().createQuery(
                    "SELECT t FROM TInventaireFamille t WHERE t.lgFAMILLEID.lgFAMILLEID LIKE ?1 AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?2")
                    .setParameter(1, lg_FAMILLE_ID).setParameter(2, lg_INVENTAIRE_ID).getSingleResult();
            // new logger().OCategory.info("CIP " + OTInventaireFamille.getLgFAMILLEID().getIntCIP());
            if (OTInventaireFamille != null) {
                result = true;
            }
        } catch (Exception e) {
            // e.printStackTrace();
        }
        return result;
    }
    // fin verifie si un article existe deja dans un inventaire

    // Liste des articles qui ne sont pas dans inventaire famille
    public List<TFamille> listTFamilleNotinInventaireFamille(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_FABRIQUANT_ID, String lg_EMPLACEMENT_ID) {

        List<TFamille> lstTFamille = new ArrayList<TFamille>();
        familleManagement OfamilleManagement = new familleManagement(this.getOdataManager());

        try {

            if (search_value.equalsIgnoreCase("") || search_value == null) {
                search_value = "%%";
            }

            new logger().OCategory
                    .info(" dans la fonction listTFamilleNotinInventaireFamille lg_INVENTAIRE_ID :" + lg_INVENTAIRE_ID
                            + " lg_FAMILLEARTICLE_ID " + lg_FAMILLEARTICLE_ID + " lg_ZONE_GEO_ID " + lg_ZONE_GEO_ID);

            jconnexion Ojconnexion = new jconnexion();
            Ojconnexion.initConnexion();
            Ojconnexion.OpenConnexion();
            // String qry = "SELECT * FROM t_famille t WHERE t.str_NAME LIKE '%" + search_value + "%' AND
            // t.lg_FAMILLE_ID NOT IN (SELECT fi.lg_FAMILLE_ID FROM t_inventaire_famille fi WHERE fi.lg_INVENTAIRE_ID =
            // '" + lg_INVENTAIRE_ID + "') ";
            /*
             * String qry = "SELECT * FROM t_famille t WHERE t.str_NAME LIKE '%" + search_value +
             * "%' AND t.lg_FAMILLEARTICLE_ID LIKE '" + lg_FAMILLEARTICLE_ID + "' AND t.lg_ZONE_GEO_ID LIKE '" +
             * lg_ZONE_GEO_ID + "' AND t.lg_FAMILLE_ID \n" +
             * "NOT IN (SELECT fi.lg_FAMILLE_ID FROM t_inventaire_famille fi WHERE fi.lg_INVENTAIRE_ID = '" +
             * lg_INVENTAIRE_ID + "') ";
             */
            String qry = "SELECT t.* FROM t_famille t, t_type_stock_famille tt WHERE tt.lg_FAMILLE_ID = t.lg_FAMILLE_ID AND tt.lg_EMPLACEMENT_ID = '"
                    + lg_EMPLACEMENT_ID + "' AND t.str_NAME LIKE '%" + search_value
                    + "%' AND t.lg_FAMILLEARTICLE_ID LIKE '" + lg_FAMILLEARTICLE_ID + "' AND t.lg_FABRIQUANT_ID LIKE '"
                    + lg_FABRIQUANT_ID + "' AND t.lg_ZONE_GEO_ID LIKE '" + lg_ZONE_GEO_ID + "' AND t.lg_FAMILLE_ID \n"
                    + "NOT IN (SELECT fi.lg_FAMILLE_ID FROM t_inventaire_famille fi WHERE fi.lg_INVENTAIRE_ID = '"
                    + lg_INVENTAIRE_ID + "') ";
            new logger().OCategory.info(qry);
            Ojconnexion.set_Request(qry);
            ResultSetMetaData rsmddatas = Ojconnexion.get_resultat().getMetaData();
            while (Ojconnexion.get_resultat().next()) {
                TFamille OTFamille = new TFamille();
                OTFamille.setLgFAMILLEID(Ojconnexion.get_resultat().getString("lg_FAMILLE_ID"));
                OTFamille.setStrNAME(Ojconnexion.get_resultat().getString("str_NAME"));
                OTFamille.setStrDESCRIPTION(Ojconnexion.get_resultat().getString("str_DESCRIPTION"));
                OTFamille.setIntPRICE(Integer.parseInt(Ojconnexion.get_resultat().getString("int_PRICE")));
                OTFamille.setIntCIP(Ojconnexion.get_resultat().getString("int_CIP"));
                OTFamille.setIntPAF(Integer.parseInt(Ojconnexion.get_resultat().getString("int_PAF")));
                OTFamille.setIntPAT(Integer.parseInt(Ojconnexion.get_resultat().getString("int_PAT")));
                // TFamille OTFamille =
                // OfamilleManagement.getTFamille(Ojconnexion.get_resultat().getString("lg_FAMILLE_ID"));
                lstTFamille.add(OTFamille);
            }
            Ojconnexion.CloseConnexion();

            /*
             * for (TFamille OTFamille : lstTFamille) { this.refresh(OTFamille); new logger().OCategory.info("Famille "
             * + OTFamille.getStrDESCRIPTION()); }
             */
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        new logger().OCategory.info("Taille liste " + lstTFamille.size());
        return lstTFamille;
    }
    // fin Liste des articles qui ne sont pas dans inventaire famille

    // fonction de cloture d'un inventaire
    public boolean closureInventaire(String lg_INVENTAIRE_ID, String lg_TYPE_STOCK_ID) {
        boolean result = false;
        List<TInventaireFamille> lstInventaireFamilles = new ArrayList<>();
        int i = 0;
        try {
            TInventaire OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
            TTypeStock OTypeStock = new StockManager(this.getOdataManager(), this.getOTUser())
                    .getTTypeStock(lg_TYPE_STOCK_ID);

            lstInventaireFamilles = this.getOdataManager().getEm().createQuery(
                    "SELECT t FROM TInventaireFamille t WHERE t.lgINVENTAIREID.lgINVENTAIREID = ?1 AND t.strSTATUT = ?2 AND t.boolINVENTAIRE = ?3")
                    .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, commonparameter.statut_enable)
                    .setParameter(3, true).getResultList();

            for (TInventaireFamille OTInventaireFamille : lstInventaireFamilles) {
                if (OTInventaireFamille.getIntNUMBER() != OTInventaireFamille.getIntNUMBERINIT()) {
                    if (new familleManagement(this.getOdataManager(), this.getOTUser()).update(
                            OTInventaireFamille.getLgFAMILLEID().getLgFAMILLEID(), OTInventaireFamille.getIntNUMBER(),
                            OTInventaireFamille.getLgINVENTAIREID().getDtCREATED(), OTypeStock)) {
                        OTInventaireFamille.setStrSTATUT(commonparameter.statut_is_Closed);
                        OTInventaireFamille.setDtUPDATED(new Date());
                        if (this.persiste(OTInventaireFamille)) {
                            i++;
                        }

                    }
                } else {
                    OTInventaireFamille.setStrSTATUT(commonparameter.statut_is_Closed);
                    OTInventaireFamille.setDtUPDATED(new Date());
                    if (this.persiste(OTInventaireFamille)) {
                        i++;
                    }
                }

            }
            // new logger().OCategory.info("Valeur i: " + i + " lstInventaireFamilles taille " +
            // lstInventaireFamilles.size());
            if (i > 0) {
                if (i == lstInventaireFamilles.size()) {
                    OInventaire.setStrSTATUT(commonparameter.statut_is_Closed);
                    OInventaire.setDtUPDATED(new Date());
                    if (this.persiste(OInventaire)) {
                        result = true;
                        this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES"));
                    }
                } else {
                    this.buildErrorTraceMessage(i + "/" + lstInventaireFamilles.size()
                            + " produits ont été pris en compte. Veuillez réessayer pour finaliser");
                }
            } else {
                this.buildErrorTraceMessage("Aucun produit pris en compte");
            }

        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de clôture de l'inventaire");
        }
        // new logger().OCategory.info("result " + result + " Message " + this.getDetailmessage());
        return result;
    }
    // fin fonction de cloture d'un inventaire

    // liste des ecarts d'inventaire (manquant ou surplus)
    public List<TInventaireFamille> listEcartInventaire(String search_value) {

        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<TInventaireFamille>();
        List<TInventaire> lstTInventaire = new ArrayList<TInventaire>();

        try {

            if (search_value.equalsIgnoreCase("") || search_value == null) {
                search_value = "%%";
            }

            // new logger().OCategory.info("search_value " + search_value + " dans la fonction listEcartInventaire
            // search_value " + search_value);
            lstTInventaire = this.listInventaire("%%", commonparameter.statut_is_Closed);
            if (lstTInventaire.size() > 0) {
                TInventaire OInventaire = lstTInventaire.get(0);
                // new logger().OCategory.info("Inventaire du " + OInventaire.getDtCREATED());
                // lstTInventaireFamille = this.getOdataManager().getEm().createQuery("SELECT t FROM TInventaireFamille
                // t, TFamille f WHERE t.lgFAMILLEID.lgFAMILLEID = f.lgFAMILLEID AND t.lgINVENTAIREID.dtCREATED = ?1 AND
                // (t.lgFAMILLEID.strDESCRIPTION LIKE ?2 OR t.lgFAMILLEID.intCIP LIKE ?3) ORDER BY
                // t.lgFAMILLEID.strDESCRIPTION ASC")
                // .setParameter(1, OInventaire.getDtCREATED()).setParameter(2, "%" + search_value +
                // "%").setParameter(3, "%" + search_value + "%").getResultList();
                //
                lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                        "SELECT t FROM TInventaireFamille t WHERE t.lgINVENTAIREID.dtCREATED = ?1 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?2 OR t.lgFAMILLEID.intCIP LIKE ?3) ORDER BY t.lgFAMILLEID.strDESCRIPTION ASC")
                        .setParameter(1, OInventaire.getDtCREATED()).setParameter(2, "%" + search_value + "%")
                        .setParameter(3, "%" + search_value + "%").getResultList();

                // new logger().OCategory.info("Taille liste " + lstTInventaireFamille.size());
                for (TInventaireFamille OTInventaireFamille : lstTInventaireFamille) {
                    this.refresh(OTInventaireFamille);
                    // new logger().OCategory.info("Famille " + OTInventaireFamille.getLgFAMILLEID().getStrDESCRIPTION()
                    // + " Date creation " + OTInventaireFamille.getLgINVENTAIREID().getDtCREATED());
                }
            }

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lstTInventaireFamille;
    }

    // liste ecart inventaire surplus
    public List<TInventaireFamille> listEcartInventaireSurplus(String search_value) {

        List<TInventaireFamille> lstTFamilleFanal = new ArrayList<TInventaireFamille>();
        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<TInventaireFamille>();
        List<TInventaire> lstTInventaire = new ArrayList<TInventaire>();

        try {

            if (search_value.equalsIgnoreCase("") || search_value == null) {
                search_value = "%%";
            }

            new logger().OCategory.info("search_value  " + search_value
                    + " dans la fonction listEcartInventaireSurplus search_value " + search_value);
            lstTInventaire = this.listInventaire("%%", commonparameter.statut_is_Closed);
            if (lstTInventaire.size() > 0) {
                TInventaire OInventaire = lstTInventaire.get(0);
                new logger().OCategory.info("Inventaire du " + OInventaire.getDtCREATED());
                lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                        "SELECT t FROM TInventaireFamille t WHERE t.lgINVENTAIREID.dtCREATED = ?1 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?2 OR t.lgFAMILLEID.intCIP LIKE ?3) ORDER BY t.lgFAMILLEID.strDESCRIPTION ASC")
                        .setParameter(1, OInventaire.getDtCREATED()).setParameter(2, "%" + search_value + "%")
                        .setParameter(3, "%" + search_value + "%").getResultList();
                new logger().OCategory.info("Taille liste " + lstTInventaireFamille.size());

                for (TInventaireFamille OTInventaireFamille : lstTInventaireFamille) {
                    this.refresh(OTInventaireFamille);
                    int ecart = OTInventaireFamille.getIntNUMBER() - OTInventaireFamille.getIntNUMBERINIT();
                    new logger().OCategory.info(
                            "ecart " + ecart + " Famille " + OTInventaireFamille.getLgFAMILLEID().getStrDESCRIPTION()
                                    + " qte finale " + OTInventaireFamille.getIntNUMBER() + " qte initiale "
                                    + OTInventaireFamille.getIntNUMBERINIT());
                    if (ecart > 0) {
                        lstTFamilleFanal.add(OTInventaireFamille);
                    }
                }
            }

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        new logger().OCategory.info("lstTFamilleFanal size " + lstTFamilleFanal.size());
        return lstTFamilleFanal;
    }

    public List<TInventaireFamille> allEcartInventaireSurplus(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, int start, int limit,
            String lg_USER_ID) {

        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();
        TInventaire OInventaire = null;
        try {

            if ("".equals(search_value)) {
                search_value = "%%";
            }

            if (!"%%".equals(lg_INVENTAIRE_ID)) {
                OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER <> t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 ORDER BY g.lgFAMILLEARTICLEID.strCODEFAMILLE , g.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .setFirstResult(start).setMaxResults(limit).getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("emplacement")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER <> t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 ORDER BY g.lgZONEGEOID.strCODE , g.strDESCRIPTION ")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .setFirstResult(start).setMaxResults(limit).getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("grossiste")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g    WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER <> t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9 ORDER BY g.lgGROSSISTEID.strCODE, g.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .setFirstResult(start).setMaxResults(limit).getResultList();
                } else {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER <> t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9 ORDER BY g.lgZONEGEOID.strLIBELLEE ASC, g.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .setFirstResult(start).setMaxResults(limit).getResultList();
                }
            } else {
                lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                        "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?6 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER <> t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9 ORDER BY g.strDESCRIPTION ASC")
                        .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                        .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                        .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                        .setFirstResult(start).setMaxResults(limit).getResultList();
            }

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        new logger().OCategory.info("lstTInventaireFamille size " + lstTInventaireFamille.size());
        return lstTInventaireFamille;

    }

    public List<TInventaireFamille> listEcartInventaireSurplus(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, int start, int limit,
            String lg_USER_ID) {

        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();
        TInventaire OInventaire = null;
        try {

            if ("".equals(search_value)) {
                search_value = "%%";
            }

            if (!"%%".equals(lg_INVENTAIRE_ID)) {
                OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 ORDER BY g.lgFAMILLEARTICLEID.strCODEFAMILLE , g.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .setFirstResult(start).setMaxResults(limit).getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("emplacement")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 ORDER BY g.lgZONEGEOID.strCODE , g.strDESCRIPTION ")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .setFirstResult(start).setMaxResults(limit).getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("grossiste")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g    WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9 ORDER BY g.lgGROSSISTEID.strCODE, g.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .setFirstResult(start).setMaxResults(limit).getResultList();
                } else {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9  ORDER BY g.lgZONEGEOID.strLIBELLEE ASC, g.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .setFirstResult(start).setMaxResults(limit).getResultList();
                }
            } else {
                lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                        "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?6 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER != t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9  ORDER BY g.strDESCRIPTION ASC")
                        .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                        .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                        .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                        .setFirstResult(start).setMaxResults(limit).getResultList();
            }

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        new logger().OCategory.info("lstTInventaireFamille size " + lstTInventaireFamille.size());
        return lstTInventaireFamille;

    }
    // fin liste ecart inventaire surplus

    // liste ecart inventaire manquant
    public List<TInventaireFamille> listEcartInventaireManquant(String search_value) {

        List<TInventaireFamille> lstTFamilleFanal = new ArrayList<TInventaireFamille>();
        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();
        List<TInventaire> lstTInventaire = new ArrayList<>();

        try {

            if (search_value.equalsIgnoreCase("") || search_value == null) {
                search_value = "%%";
            }

            new logger().OCategory.info("search_value  " + search_value
                    + " dans la fonction listEcartInventaireManquant search_value " + search_value);
            lstTInventaire = this.listInventaire("%%", commonparameter.statut_is_Closed);
            if (lstTInventaire.size() > 0) {
                TInventaire OInventaire = lstTInventaire.get(0);
                new logger().OCategory.info("Inventaire du " + OInventaire.getDtCREATED());
                lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                        "SELECT t FROM TInventaireFamille t WHERE t.lgINVENTAIREID.dtCREATED = ?1 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?2 OR t.lgFAMILLEID.intCIP LIKE ?3) ORDER BY t.lgFAMILLEID.strDESCRIPTION ASC")
                        .setParameter(1, OInventaire.getDtCREATED()).setParameter(2, "%" + search_value + "%")
                        .setParameter(3, "%" + search_value + "%").getResultList();
                new logger().OCategory.info("Taille liste " + lstTInventaireFamille.size());

                for (TInventaireFamille OTInventaireFamille : lstTInventaireFamille) {
                    this.refresh(OTInventaireFamille);
                    int ecart = OTInventaireFamille.getIntNUMBER() - OTInventaireFamille.getIntNUMBERINIT();
                    new logger().OCategory.info(
                            "ecart " + ecart + " Famille " + OTInventaireFamille.getLgFAMILLEID().getStrDESCRIPTION()
                                    + " qte finale " + OTInventaireFamille.getIntNUMBER() + " qte initiale "
                                    + OTInventaireFamille.getIntNUMBERINIT());
                    if (ecart < 0) {
                        lstTFamilleFanal.add(OTInventaireFamille);
                    }
                }
            }

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        new logger().OCategory.info("lstTFamilleFanal size " + lstTFamilleFanal.size());
        return lstTFamilleFanal;

    }

    public List<TInventaireFamille> listEcartInventaireManquant(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, int start, int limit,
            String lg_USER_ID) {

        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();
        TInventaire OInventaire = null;
        try {

            if ("".equals(search_value)) {
                search_value = "%%";
            }

            if (!"%%".equals(lg_INVENTAIRE_ID)) {
                OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille f WHERE f.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND f.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND f.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND f.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (f.strDESCRIPTION LIKE ?5 OR f.intCIP LIKE ?5 OR f.lgGROSSISTEID.strCODE LIKE ?5 OR f.intEAN13 LIKE ?5) AND (t.intNUMBER - t.intNUMBERINIT < ?7) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 ORDER BY f.lgFAMILLEARTICLEID.strLIBELLE , f.strDESCRIPTION ")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, 0).setParameter(8, true)
                            .setParameter(9, lg_USER_ID).setFirstResult(start).setMaxResults(limit).getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("emplacement")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER - t.intNUMBERINIT < ?7) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9  ORDER BY g.lgZONEGEOID.strLIBELLEE ASC, g.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, 0).setParameter(8, true)
                            .setParameter(9, lg_USER_ID).setFirstResult(start).setMaxResults(limit).getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("grossiste")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER - t.intNUMBERINIT < ?7) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9 ORDER BY  g.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, 0).setParameter(8, true)
                            .setParameter(9, lg_USER_ID).setFirstResult(start).setMaxResults(limit).getResultList();
                } else {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER - t.intNUMBERINIT < ?7) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9 ORDER BY g.lgZONEGEOID.strLIBELLEE ASC, g.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, 0).setParameter(8, true)
                            .setParameter(9, lg_USER_ID).setFirstResult(start).setMaxResults(limit).getResultList();
                }
            } else {
                lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                        "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER - t.intNUMBERINIT < ?7) AND t.boolINVENTAIRE = ?8  ORDER BY g.strDESCRIPTION ASC")
                        .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                        .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                        .setParameter(5, search_value + "%").setParameter(7, 0).setParameter(8, true)
                        .setFirstResult(start).setMaxResults(limit).getResultList();
            }

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        new logger().OCategory.info("lstTInventaireFamille size " + lstTInventaireFamille.size());
        return lstTInventaireFamille;

    }
    // fin liste ecart inventaire manquant
    // fin liste des ecarts d'inventaire (manquant ou surplus)

    // liste des produits alertes
    public List<TInventaireFamille> listAlertInventaire(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, int int_ALERTE, int start,
            int limit) {

        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();
        TInventaireFamille famille;

        TInventaire OInventaire = null;
        try {

            if ("".equals(search_value)) {
                search_value = "%%";
            }
            if (!"%%".equals(lg_INVENTAIRE_ID)) {
                OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > ?7) AND t.boolINVENTAIRE = ?8 ORDER BY g.lgFAMILLEARTICLEID.strCODEFAMILLE ASC, g.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, int_ALERTE).setParameter(8, true)
                            .setFirstResult(start).setMaxResults(limit).getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("emplacement")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT  DISTINCT t FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > ?7) AND t.boolINVENTAIRE = ?8  ORDER BY g.lgZONEGEOID.strCODE ASC, g.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, int_ALERTE).setParameter(8, true)
                            .setFirstResult(start).setMaxResults(limit).getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("grossiste")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > ?7) AND t.boolINVENTAIRE = ?8  ORDER BY g.lgGROSSISTEID.strCODE , g.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, int_ALERTE).setParameter(8, true)
                            .setFirstResult(start).setMaxResults(limit).getResultList();
                } else {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > ?7) AND t.boolINVENTAIRE = ?8  ORDER BY g.lgZONEGEOID.strLIBELLEE ASC, g.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, int_ALERTE).setParameter(8, true)
                            .setFirstResult(start).setMaxResults(limit).getResultList();
                }
            } else {
                lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                        "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?6 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > ?7) AND t.boolINVENTAIRE = ?8 ORDER BY g.strDESCRIPTION ASC")
                        .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                        .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                        .setParameter(5, search_value + "%").setParameter(6, search_value + "%")
                        .setParameter(7, int_ALERTE).setParameter(8, true).setFirstResult(start).setMaxResults(limit)
                        .getResultList();
            }

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        new logger().OCategory.info("lstTInventaireFamille size " + lstTInventaireFamille.size());
        return lstTInventaireFamille;

    }

    // fin liste des produits alertes
    // exportation en fichier txt ou csv
    public String getFilePathToExportTxtOrCsv(String str_TYPEREPORT, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID) {
        String FILEPATH = "";
        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();
        TInventaire OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);

        // charge la liste des inventaires details
        lstTInventaireFamille = this.listTFamilleByInventaire("", lg_INVENTAIRE_ID, lg_FAMILLEARTICLE_ID,
                lg_ZONE_GEO_ID, lg_GROSSISTE_ID, true);

        if (str_TYPEREPORT.equals(commonparameter.type_txt)) {
            FILEPATH = this.ExportToTxt(lstTInventaireFamille, OInventaire);
        } else if (str_TYPEREPORT.equals(commonparameter.type_csv)) {
            FILEPATH = this.ExportToCsv(lstTInventaireFamille, OInventaire);
        }
        return FILEPATH;
    }
    // exportation en fichier txt ou csv

    // exportation inventaire en txt
    public String ExportToTxt(List<TInventaireFamille> lstTInventaireFamille, TInventaire OTInventaire) {
        String str_NAMEFILE = "";
        String PATHSYSTEM = "";
        String filepath = "";
        jdom.InitRessource();
        jdom.LoadRessource();
        date Key = new date();

        try {

            str_NAMEFILE = "inventaire_" + this.getKey().getComplexId() + commonparameter.extension_txt;
            filepath = jdom.path_export_txt + str_NAMEFILE;

            File ff = new File(filepath); // définir l'arborescence
            ff.createNewFile();
            FileWriter ffw = new FileWriter(ff);

            try {
                ffw.write("Inventaire du " + OTInventaire.getDtCREATED() + "\n\n");
                ffw.write("Libellé: " + OTInventaire.getStrNAME() + "\n");
                ffw.write("Commentaire: " + OTInventaire.getStrDESCRIPTION() + "\n");
                ffw.write("Opérateur: " + OTInventaire.getLgUSERID().getStrFIRSTNAME() + " "
                        + OTInventaire.getLgUSERID().getStrLASTNAME() + "\n");
                ffw.write("\n\n");
                // ecriture du detail de l'inventaire
                for (TInventaireFamille OTInventaireFamille : lstTInventaireFamille) {
                    ffw.write(OTInventaireFamille.getLgFAMILLEID().getIntCIP() + " *** "
                            + OTInventaireFamille.getLgFAMILLEID().getStrDESCRIPTION() + " *** "
                            + OTInventaireFamille.getLgFAMILLEID().getIntPRICE() + " *** "
                            + OTInventaireFamille.getLgFAMILLEID().getIntPAT() + " *** "
                            + OTInventaireFamille.getLgFAMILLEID().getIntPAF() + " *** "
                            + OTInventaireFamille.getIntNUMBER() + "\n");
                }
                ffw.write("\n\n");
                ffw.write("Date de création du fichier: " + new Date()); // écrire une ligne dans le fichier
                // resultat.txt
                ffw.write("\n"); // forcer le passage à la ligne
                ffw.close(); // fermer le fichier à la fin des traitements
            } catch (Exception e) {
                e.printStackTrace();
            }

            System.out.println("Fichier txt généré avec succès! Chemin  " + filepath);

        } catch (Exception ex) {
            System.out.println(ex);
        }
        return filepath;
    }

    // exportation inventaire en csv
    public String ExportToCsv(List<TInventaireFamille> lstTInventaireFamille, TInventaire OTInventaire) {
        String str_NAMEFILE = "";
        String PATHSYSTEM = "";
        String filepath = "";
        jdom.InitRessource();
        jdom.LoadRessource();
        date Key = new date();

        try {

            str_NAMEFILE = "inventaire_" + this.getKey().getComplexId() + commonparameter.extension_csv;
            filepath = jdom.path_export_csv + str_NAMEFILE;

            List<String> lstData = new ArrayList<>();
            // String ItemDataHeader = "Inventaire du " + oTInventaire.getDtCREATED() + "\n\n"
            // + oTInventaire.getStrNAME() + ";"
            // + oTInventaire.getStrDESCRIPTION() + ";"
            // + oTInventaire.getLgUSERID().getStrFIRSTNAME() + " "
            // + oTInventaire.getLgUSERID().getStrLASTNAME() + "\n\n";
            // lstData.add(ItemDataHeader);
            for (TInventaireFamille OTInventaireFamille : lstTInventaireFamille) {
                String ItemData = OTInventaireFamille.getLgFAMILLEID().getIntCIP() + ";"
                        + OTInventaireFamille.getLgFAMILLEID().getStrDESCRIPTION() + ";"
                        + OTInventaireFamille.getLgFAMILLEID().getIntPRICE() + ";"
                        + OTInventaireFamille.getLgFAMILLEID().getIntPAT() + ";"
                        + OTInventaireFamille.getLgFAMILLEID().getIntPAF() + ";" + OTInventaireFamille.getIntNUMBER();

                lstData.add(ItemData);
                // ffw.write(OTInventaireFamille.getIntCIP() + ";" + OTInventaireFamille.getStrDESCRIPTION() + ";" +
                // OTInventaireFamille.getIntPRICE() + ";" + OTInventaireFamille.getLgFAMILLEID().getIntPAT() + ";" +
                // OTInventaireFamille.getLgFAMILLEID().getIntPAF() + ";" + OTInventaireFamille.getIntNUMBER() + ";" +
                // OTInventaireFamille.getIntCOUTPAT() + ";" + OTInventaireFamille.getIntCOUTPAF() + "\n");
            }

            CsvFiles OCsvFiles = new CsvFiles();
            OCsvFiles.setPath_outut(filepath);
            OCsvFiles.SaveToFile(lstData);
            /*
             * File ff = new File(filepath); // définir l'arborescence ff.createNewFile(); FileWriter ffw = new
             * FileWriter(ff);
             *
             * try { ffw.write("Inventaire du " + oTInventaire.getDtCREATED() + "\n\n");
             * ffw.write(oTInventaire.getStrNAME() + ";" + oTInventaire.getStrDESCRIPTION() + ";" +
             * oTInventaire.getLgUSERID().getStrFIRSTNAME() + " " + oTInventaire.getLgUSERID().getStrLASTNAME() +
             * "\n\n"); //ecriture du detail de l'inventaire for (TInventaireFamille OTInventaireFamille :
             * lstTInventaireFamille) { ffw.write(OTInventaireFamille.getIntCIP() + ";" +
             * OTInventaireFamille.getStrDESCRIPTION() + ";" + OTInventaireFamille.getIntPRICE() + ";" +
             * OTInventaireFamille.getLgFAMILLEID().getIntPAT() + ";" + OTInventaireFamille.getLgFAMILLEID().getIntPAF()
             * + ";" + OTInventaireFamille.getIntNUMBER() + ";" + OTInventaireFamille.getIntCOUTPAT() + ";" +
             * OTInventaireFamille.getIntCOUTPAF() + "\n"); } ffw.write("\n\n");
             * ffw.write("Date de création du fichier: " + new Date()); // écrire une ligne dans le fichier resultat.txt
             * ffw.write("\n"); // forcer le passage à la ligne ffw.close(); // fermer le fichier à la fin des
             * traitements } catch (Exception e) { e.printStackTrace(); }
             */
            System.out.println("Fichier csv généré avec succès! Chemin  " + filepath);

        } catch (Exception ex) {
            System.out.println(ex);
        }
        return filepath;
    }

    // Liste des inventaires d'un article sur une période
    public List<TInventaireFamille> listTInventaireFamille(String search_value, Date dtDEBUT, Date dtFin,
            String lg_FAMILLE_ID, String lg_USER_ID, String lg_INVENTAIRE_ID) {

        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();

        try {
            if (search_value.equalsIgnoreCase("") || search_value == null) {
                search_value = "%%";
            }
            // new logger().OCategory.info("dtDEBUT " + dtDEBUT + " dtFin " + dtFin);
            lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                    "SELECT t FROM TInventaireFamille t WHERE (t.dtCREATED BETWEEN ?3 AND ?4) AND t.lgFAMILLEID.lgFAMILLEID LIKE ?6 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?1 OR t.lgFAMILLEID.intCIP LIKE ?1 OR t.lgFAMILLEID.strNAME LIKE ?1) AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?2 AND t.lgINVENTAIREID.lgUSERID.lgUSERID LIKE ?5 AND t.lgINVENTAIREID.strSTATUT LIKE ?7 ORDER BY t.lgINVENTAIREID.dtCREATED DESC")
                    .setParameter(1, "%" + search_value + "%").setParameter(2, lg_INVENTAIRE_ID)
                    .setParameter(3, dtDEBUT).setParameter(4, dtFin).setParameter(5, lg_USER_ID)
                    .setParameter(6, lg_FAMILLE_ID).setParameter(7, commonparameter.statut_enable).getResultList();

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        new logger().OCategory.info("lstTInventaireFamille taille " + lstTInventaireFamille.size());
        return lstTInventaireFamille;
    }
    // fin Liste des inventaires d'un article sur une période

    // quantité inventoriée d'un article
    public int getQauntityInventaireByArticle(String search_value, Date dtDEBUT, Date dtFin, String lg_FAMILLE_ID,
            String lg_USER_ID, String lg_INVENTAIRE_ID) {

        int result = 0;
        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();

        try {
            if (search_value.equalsIgnoreCase("") || search_value == null) {
                search_value = "%%";
            }
            lstTInventaireFamille = this.listTInventaireFamille(search_value, dtDEBUT, dtFin, lg_FAMILLE_ID, lg_USER_ID,
                    lg_INVENTAIRE_ID);
            for (TInventaireFamille OTInventaireFamille : lstTInventaireFamille) {
                result += OTInventaireFamille.getIntNUMBER();
            }
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        new logger().OCategory.info("result:" + result);
        return result;
    }

    // fin quantité d'entree ou sortie d'un article
    // liste objet article
    public List<EntityData> showAllOrOneArticleByInventaire(String search_value, String lg_FAMILLE_ID,
            String lg_INVENTAIRE_ID, String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_FABRIQUANT_ID,
            String lg_EMPLACEMENT_ID) {

        List<EntityData> Lst = new ArrayList<>();
        List<TFamille> lstTFamille = new ArrayList<>();
        EntityData OEntityData = null;

        try {
            lstTFamille = this.getOdataManager().getEm().createQuery(
                    "SELECT t FROM TFamille t, TTypeStockFamille tt WHERE tt.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID AND (t.strNAME LIKE ?1 OR t.strDESCRIPTION LIKE ?1 OR t.intCIP LIKE ?1 OR t.intEAN13 LIKE ?1) AND t.lgFAMILLEID LIKE ?3 AND t.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND t.lgZONEGEOID.lgZONEGEOID LIKE ?5 AND t.lgFABRIQUANTID.lgFABRIQUANTID LIKE ?6 AND t.strSTATUT = ?7 AND tt.lgEMPLACEMENTID.lgEMPLACEMENTID LIKE ?8")
                    .setParameter(1, search_value + "%").setParameter(3, lg_FAMILLE_ID)
                    .setParameter(4, lg_FAMILLEARTICLE_ID).setParameter(5, lg_ZONE_GEO_ID)
                    .setParameter(6, lg_FABRIQUANT_ID).setParameter(7, commonparameter.statut_enable)
                    .setParameter(8, lg_EMPLACEMENT_ID).getResultList();

            for (TFamille OTFamille : lstTFamille) {
                OEntityData = new EntityData();
                OEntityData.setStr_value1(OTFamille.getLgFAMILLEID());
                OEntityData.setStr_value2(OTFamille.getStrNAME());
                OEntityData.setStr_value3(OTFamille.getStrDESCRIPTION());
                OEntityData.setStr_value4(String.valueOf(OTFamille.getIntPRICE()));
                OEntityData.setStr_value5(OTFamille.getIntCIP());
                OEntityData.setStr_value6(String.valueOf(OTFamille.getIntPAF()));
                OEntityData.setStr_value7(String.valueOf(OTFamille.getIntPAT()));
                OEntityData.setStr_value8(
                        String.valueOf(this.isExistArticleInventaire(lg_INVENTAIRE_ID, OTFamille.getLgFAMILLEID())));

                Lst.add(OEntityData);
            }

        } catch (Exception ex) {
            new logger().OCategory.fatal(ex.getMessage());
        }
        new logger().OCategory.info("Taille liste " + Lst.size());
        return Lst;
    }
    // fin liste objet article

    // function creation inventaire 12042016 kobena
    /**
     * Creation d'un inventaire portant sur PLUSIEURS valeurs d'un meme axe.
     *
     * <p>
     * L'ecran ne proposait qu'une valeur : un emplacement, une famille ou un grossiste. On peut desormais en cocher
     * plusieurs. La procedure stockee qui remplit les lignes n'est PAS modifiee : elle est simplement appelee une fois
     * par valeur cochee, avec le meme inventaire. Comme un produit appartient a un seul rayon, une seule famille et un
     * seul grossiste, cocher plusieurs valeurs d'un meme axe ne peut pas creer de doublon.
     *
     * <p>
     * Une liste de valeurs vide signifie "toutes" : on retombe alors sur un unique appel avec le joker, c'est-a-dire
     * exactement le comportement precedent.
     *
     * @param axe
     *            EMPLACEMENT, FAMILLE ou GROSSISTE : designe sur quel critere portent les valeurs
     *
     * @return nombre total de lignes creees ; l'inventaire est supprime s'il n'en reste aucune
     */
    /**
     * Retire de l'inventaire les produits dont le nom ne commence pas par une lettre de l'intervalle ; rend le nombre
     * de lignes gardees.
     */
    long garderLettres(String inventaireId, String lettreDebut, String lettreFin) {
        javax.persistence.EntityManager em = this.getOdataManager().getEm();
        String premiere = "UPPER(LEFT(TRIM(f.str_NAME), 1))";
        boolean ouverte = !em.getTransaction().isActive();
        if (ouverte) {
            em.getTransaction().begin();
        }
        em.createNativeQuery(
                "DELETE i FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID"
                        + " WHERE i.lg_INVENTAIRE_ID = ?1 AND NOT (" + premiere + " BETWEEN ?2 AND ?3)")
                .setParameter(1, inventaireId).setParameter(2, lettreDebut == null ? "A" : lettreDebut)
                .setParameter(3, lettreFin == null ? "Z" : lettreFin).executeUpdate();
        if (ouverte) {
            em.getTransaction().commit();
        }
        Object n = em.createNativeQuery("SELECT COUNT(*) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = ?1")
                .setParameter(1, inventaireId).getSingleResult();
        return ((Number) n).longValue();
    }

    /** Identifiant du dernier inventaire cree par createInventaireMultiCriteres (null si aucun). */
    private String dernierInventaireCree;

    public String getDernierInventaireCree() {
        return dernierInventaireCree;
    }

    public long createInventaireMultiCriteres(String str_NAME, List<String> valeurs, String axe, String str_BEGIN,
            String str_END, String str_TYPE, int bool_INVENTAIRE, String stockFilter, Integer stockProduit) {
        return createInventaireMultiCriteres(str_NAME, valeurs, axe, str_BEGIN, str_END, str_TYPE, bool_INVENTAIRE,
                stockFilter, stockProduit, null, null);
    }

    /**
     * Besoins du 11/10 (point 15) : meme creation, limitee aux produits dont le nom commence par une lettre de
     * {@code lettreDebut} a {@code lettreFin} (incluses ; null = pas de limite de ce cote). Les lignes hors intervalle
     * sont retirees juste apres la creation, sans toucher aux procedures d'inventaire.
     */
    public long createInventaireMultiCriteres(String str_NAME, List<String> valeurs, String axe, String str_BEGIN,
            String str_END, String str_TYPE, int bool_INVENTAIRE, String stockFilter, Integer stockProduit,
            String lettreDebut, String lettreFin) {
        long count = 0;
        Date today = new Date();
        TInventaire creePartiellement = null;
        try {
            // L'utilisateur de la session a ete charge par une AUTRE couche de persistance et n'est
            // plus rattache a la sienne. L'attacher tel quel au nouvel inventaire fait remonter ses
            // collections paresseuses au moment de la validation, et la creation echoue par
            // intermittence - selon que ces collections avaient deja ete lues ou non. On repasse
            // donc par l'utilisateur relu ICI, dans le contexte courant.
            TUser auteur = this.getOdataManager().getEm().find(TUser.class, this.getOTUser().getLgUSERID());
            if (auteur == null) {
                this.buildErrorTraceMessage("Utilisateur introuvable : création de l'inventaire abandonnée");
                return 0;
            }

            TInventaire oTInventaire = new TInventaire(this.getKey().getComplexId());
            oTInventaire.setStrNAME(str_NAME);
            oTInventaire.setStrDESCRIPTION(str_NAME);
            oTInventaire.setLgUSERID(auteur);
            oTInventaire.setStrTYPE(str_TYPE.toLowerCase());
            oTInventaire.setStrSTATUT(commonparameter.statut_enable);
            oTInventaire.setDtCREATED(today);
            oTInventaire.setDtUPDATED(today);
            oTInventaire.setLgEMPLACEMENTID(auteur.getLgEMPLACEMENTID());
            if (!this.persiste(oTInventaire)) {
                this.buildErrorTraceMessage("Echec de création de l'inventaire");
                return ECHEC_TECHNIQUE;
            }
            creePartiellement = oTInventaire;
            dernierInventaireCree = oTInventaire.getLgINVENTAIREID();

            List<String> aParcourir = (valeurs == null || valeurs.isEmpty()) ? Arrays.asList("%%") : valeurs;
            for (String valeur : aParcourir) {
                String zone = "%%", famille = "%%", grossiste = "%%";
                if ("EMPLACEMENT".equalsIgnoreCase(axe)) {
                    zone = valeur;
                } else if ("FAMILLE".equalsIgnoreCase(axe)) {
                    famille = valeur;
                } else if ("GROSSISTE".equalsIgnoreCase(axe)) {
                    grossiste = valeur;
                }
                count += this.createInventaireFamille("%%", oTInventaire.getLgINVENTAIREID(), famille, zone, grossiste,
                        str_BEGIN, str_END, bool_INVENTAIRE, str_TYPE, stockFilter, stockProduit);
            }

            if (count > 0 && (lettreDebut != null || lettreFin != null)) {
                count = garderLettres(oTInventaire.getLgINVENTAIREID(), lettreDebut, lettreFin);
            }
            if (count == 0) {
                // Meme regle que la creation a critere unique : pas de ligne, pas d'inventaire.
                this.delete(oTInventaire);
            }
            this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES"));
        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de création de l'inventaire");
            new logger().OCategory.info(this.getDetailmessage());
            // Ne pas laisser derriere soi un inventaire vide : l'ecran annonce un echec, la liste
            // ne doit pas afficher une ligne creee a moitie.
            if (creePartiellement != null) {
                try {
                    this.delete(creePartiellement);
                } catch (Exception suppression) {
                    new logger().OCategory
                            .info("Inventaire incomplet non supprime : " + creePartiellement.getLgINVENTAIREID());
                }
            }
            return ECHEC_TECHNIQUE;
        }
        return count;
    }

    /** Retour de createInventaireMultiCriteres signalant un echec TECHNIQUE, distinct de "aucune ligne". */
    public static final long ECHEC_TECHNIQUE = -1L;

    public long createInventaire(String str_NAME, String lg_FAMILLE_ID, String str_DESCRIPTION,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, String str_BEGIN,
            String str_END, String str_TYPE, int bool_INVENTAIRE, String stockFilter, Integer stockProduit) {
        long count = 0;
        Date today = new Date();
        try {
            TInventaire oTInventaire = new TInventaire(this.getKey().getComplexId());
            oTInventaire.setStrNAME(str_NAME);
            oTInventaire.setStrDESCRIPTION(str_NAME);
            oTInventaire.setLgUSERID(this.getOTUser());
            oTInventaire.setStrTYPE(str_TYPE.toLowerCase());
            oTInventaire.setStrSTATUT(commonparameter.statut_enable);
            oTInventaire.setDtCREATED(today);
            oTInventaire.setDtUPDATED(today);
            oTInventaire.setLgEMPLACEMENTID(this.getOTUser().getLgEMPLACEMENTID());
            if (this.persiste(oTInventaire)) {
                count = this.createInventaireFamille(lg_FAMILLE_ID, oTInventaire.getLgINVENTAIREID(),
                        lg_FAMILLEARTICLE_ID, lg_ZONE_GEO_ID, lg_GROSSISTE_ID, str_BEGIN, str_END, bool_INVENTAIRE,
                        str_TYPE, stockFilter, stockProduit);
                if (count == 0) {
                    this.delete(oTInventaire);
                }

                this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES"));
            } else {
                this.buildErrorTraceMessage("Echec de création de l'inventaire");
            }

            new logger().OCategory.info(this.getDetailmessage());

        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de création de l'inventaire");
            new logger().OCategory.info(this.getDetailmessage());

        }
        return count;
    }

    public long createInventaireFamille(String lg_FAMILLE_ID, String LG_INVENTAIRE_ID, String lg_FAMILLEARTICLE_ID,
            String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, String str_BEGIN, String str_END, int bool_INVENTAIRE,
            String str_TYPE, String stockFilter, Integer stockProduit) {
        long count = 0;
        String lg_EMPLACEMENT_ID = this.getOTUser().getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        String lg_TYPE_STOCK = "1";
        if (!lg_EMPLACEMENT_ID.equals("1")) {
            lg_TYPE_STOCK = "3";
        }
        if (stockProduit == null) {
            stockFilter = "ALL";
        }
        String query = " CALL `proc_inventaire`('" + lg_FAMILLE_ID + "','" + lg_EMPLACEMENT_ID + "','" + lg_GROSSISTE_ID
                + "','" + lg_FAMILLEARTICLE_ID + "','" + lg_TYPE_STOCK + "','" + lg_ZONE_GEO_ID + "','"
                + LG_INVENTAIRE_ID + "'," + bool_INVENTAIRE + ",'" + stockFilter + "'," + stockProduit + "    )";

        if (!"".equals(str_BEGIN)) {
            switch (str_TYPE) {
            case "Famille":

                query = "CALL `proc_inventaire_famille_twocriteria` ('" + str_BEGIN + "','" + str_END + "','"
                        + lg_EMPLACEMENT_ID + "','" + lg_TYPE_STOCK + "','" + LG_INVENTAIRE_ID + "'" + ",'"
                        + stockFilter + "'," + stockProduit + " )";

                break;
            case "Emplacement":

                query = "CALL `proc_inventaire_zone_twocriteria` ('" + str_BEGIN + "','" + str_END + "','"
                        + lg_EMPLACEMENT_ID + "','" + lg_TYPE_STOCK + "','" + LG_INVENTAIRE_ID + "'" + ",'"
                        + stockFilter + "'," + stockProduit + " )";

                break;
            case "Grossiste":

                query = "CALL `proc_inventaire_grossiste_twocriteria` ('" + str_BEGIN + "','" + str_END + "','"
                        + lg_EMPLACEMENT_ID + "','" + lg_TYPE_STOCK + "','" + LG_INVENTAIRE_ID + "'" + ",'"
                        + lg_GROSSISTE_ID + "'," + ",'" + stockFilter + "'," + stockProduit + " )";

                break;

            }

        }

        try {
            Object result = this.getOdataManager().getEm().createNativeQuery(query).getSingleResult();
            count = Long.valueOf(result + "");

        } catch (Exception e) {
            count = 0;
            e.printStackTrace();
        }

        return count;
    }

    public boolean updateInventaireUnitaireFamille(String lg_INVENTAIRE_ID, String lg_FAMILLE_ID,
            boolean bool_INVENTAIRE) {
        boolean result = false;
        TInventaireFamille OInventaireFamille = null;
        try {
            OInventaireFamille = this.getOdataManager().getEm().find(TInventaireFamille.class,
                    Long.valueOf(lg_FAMILLE_ID));
            if (OInventaireFamille == null) {
                this.buildErrorTraceMessage("Echec de l'opération");
                return result;
            }
            OInventaireFamille.setBoolINVENTAIRE(bool_INVENTAIRE);
            if (this.persiste(OInventaireFamille)) {
                result = true;
                this.buildSuccesTraceMessage(this.getOTranslate().getValue("SUCCES"));
            } else {
                this.buildErrorTraceMessage("Echec de l'opération");
            }
        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de l'opération");
        }
        return result;
    }

    /** refus de l'ancienne cloture quand l'inventaire porte des MAJ de la reserve (lu par ws_transactions.jsp) */
    public static final String MESSAGE_CLOTURE_MAJ_RESERVE = "Cet inventaire contient des MAJ de la réserve : clôturez-le par l'écran.";

    private boolean refusMajReserve;
    private boolean echecCloture;

    /** vrai si la derniere cloture a echoue (verrou non obtenu, erreur SQL) : rien n'a ete cloture */
    public boolean isEchecCloture() {
        return echecCloture;
    }

    /** vrai si la derniere cloture a ete refusee parce que l'inventaire porte des MAJ de la reserve */
    public boolean isRefusMajReserve() {
        return refusMajReserve;
    }

    public long clotureInventaire(String LG_INVENTAIRE_ID) {
        long count = 0;
        refusMajReserve = false;
        echecCloture = false;
        /*
         * Contre-verification du 13/12 : l'ancienne cloture (procedure stockee) ne connait pas les MAJ rapides de la
         * reserve saisies dans l'inventaire ; elle les perdrait. Un tel inventaire se cloture par l'ecran. Seconde
         * relecture : le controle et la procedure tournent dans UNE transaction ouverte par le verrou de l'inventaire
         * (celui que prend la saisie d'une MAJ) : une MAJ ne peut plus s'enregistrer entre les deux. La procedure
         * valide elle-meme a la fin (COMMIT), ce qui libere le verrou.
         */
        javax.persistence.EntityManager em = this.getOdataManager().getEm();
        String lg_EMPLACEMENT_ID = this.getOTUser().getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        String lg_TYPE_STOCK = "1";
        if (!lg_EMPLACEMENT_ID.equals("1")) {
            lg_TYPE_STOCK = "3";
        }
        String query = " CALL `proc_clotureinentaire`('" + lg_TYPE_STOCK + "','" + this.getOTUser().getLgUSERID()
                + "','" + LG_INVENTAIRE_ID + "','" + lg_EMPLACEMENT_ID + "')";
        boolean ouverte = !em.getTransaction().isActive();
        try {
            if (ouverte) {
                em.getTransaction().begin();
            }
            em.createNativeQuery("SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = ?1 FOR UPDATE")
                    .setParameter(1, LG_INVENTAIRE_ID).getResultList();
            Object majs = em.createNativeQuery("SELECT COUNT(*) FROM t_inventaire_famille"
                    + " WHERE lg_INVENTAIRE_ID = ?1 AND (int_MAJ_QTE IS NOT NULL OR int_RESERVE_COMPTEE IS NOT NULL)")
                    .setParameter(1, LG_INVENTAIRE_ID).getSingleResult();
            if (((Number) majs).longValue() > 0) {
                if (ouverte && em.getTransaction().isActive()) {
                    em.getTransaction().rollback();
                }
                refusMajReserve = true;
                this.buildErrorTraceMessage(MESSAGE_CLOTURE_MAJ_RESERVE);
                return 0;
            }
            Object result = em.createNativeQuery(query).getSingleResult();
            count = Long.valueOf(result + "");
            if (ouverte && em.getTransaction().isActive()) {
                em.getTransaction().commit();
            }
        } catch (Exception e) {
            count = 0;
            /*
             * troisieme relecture Codex : un echec (verrou non obtenu dans le delai, erreur SQL) n'est plus annonce
             * comme une cloture reussie par ws_transactions.jsp
             */
            echecCloture = true;
            e.printStackTrace();
            try {
                if (ouverte && em.getTransaction().isActive()) {
                    em.getTransaction().rollback();
                }
            } catch (Exception r) {
                r.printStackTrace();
            }
        }

        return count;
    }

    /**
     * Demande a EclipseLink de charger EN LOT les entites liees d'une page d'inventaire.
     *
     * <p>
     * Les associations de TInventaireFamille vers le produit, et du produit vers son rayon, sa famille et son
     * grossiste, sont declarees en ManyToOne sans mode de chargement : elles sont donc EAGER. Sans indication, chaque
     * ligne affichee provoque ses propres lectures, et le cout d'une page devient proportionnel a la taille de la page
     * plutot qu'au travail reel - c'est ce qui rendait l'ouverture d'une fiche aussi lente pour 344 lignes que pour
     * 8086.
     *
     * <p>
     * Le lot ne change RIEN au resultat : ce sont les memes entites, ramenees en une requete par association au lieu
     * d'une par ligne.
     *
     * <p>
     * J28-7 : le fournisseur JPA est Hibernate, qui ignorait les indications « eclipselink.batch » et le journalisait a
     * chaque page. Elles sont retirees ; la requete est rendue telle quelle, comme Hibernate l'executait deja.
     */
    private javax.persistence.Query lecturesEnLot(javax.persistence.Query q) {
        return q;
    }

    public List<TInventaireFamille> listTFamilleByInventaire(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, boolean boolINVENTAIRE,
            int start, int limit, String lg_USER_ID) {
        System.err.println(
                "(******************************************************************************************)");
        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();
        TInventaire OInventaire = null;
        try {

            if (search_value.equalsIgnoreCase("") || search_value == null) {
                search_value = "%%";
            }

            if (!"%%".equals(lg_INVENTAIRE_ID)) {
                OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {
                    lstTInventaireFamille = lecturesEnLot(this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t WHERE EXISTS (SELECT 1 FROM TFamilleGrossiste gx WHERE gx.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID) AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR EXISTS (SELECT 1 FROM TFamilleGrossiste gs WHERE gs.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND gs.strCODEARTICLE LIKE ?6) OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 ORDER BY t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE ASC, t.lgFAMILLEID.strDESCRIPTION")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE)
                            .setParameter(9, lg_USER_ID).setFirstResult(start).setMaxResults(limit)
                            .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS)).getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("emplacement")) {
                    lstTInventaireFamille = lecturesEnLot(this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t WHERE EXISTS (SELECT 1 FROM TFamilleGrossiste gx WHERE gx.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID) AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR EXISTS (SELECT 1 FROM TFamilleGrossiste gs WHERE gs.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND gs.strCODEARTICLE LIKE ?6) OR t.lgFAMILLEID.intEAN13 LIKE ?6  OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 GROUP BY t.lgFAMILLEID.lgFAMILLEID ORDER BY t.lgFAMILLEID.lgZONEGEOID.strCODE ASC, t.lgFAMILLEID.strNAME ASC ")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE)
                            .setParameter(9, lg_USER_ID).setFirstResult(start).setMaxResults(limit)
                            .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS)).getResultList();

                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("grossiste")) {
                    lstTInventaireFamille = lecturesEnLot(this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t WHERE EXISTS (SELECT 1 FROM TFamilleGrossiste gx WHERE gx.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID) AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR EXISTS (SELECT 1 FROM TFamilleGrossiste gs WHERE gs.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND gs.strCODEARTICLE LIKE ?6) OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 GROUP BY t.lgFAMILLEID.lgFAMILLEID ORDER BY t.lgFAMILLEID.lgGROSSISTEID.strCODE ASC, t.lgFAMILLEID.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE)
                            .setParameter(9, lg_USER_ID).setFirstResult(start).setMaxResults(limit)
                            .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS)).getResultList();
                } else {
                    lstTInventaireFamille = lecturesEnLot(this.getOdataManager().getEm().createQuery(
                            "SELECT DISTINCT t FROM TInventaireFamille t WHERE EXISTS (SELECT 1 FROM TFamilleGrossiste gx WHERE gx.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID) AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR EXISTS (SELECT 1 FROM TFamilleGrossiste gs WHERE gs.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND gs.strCODEARTICLE LIKE ?6) OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 GROUP BY t.lgFAMILLEID.lgFAMILLEID ORDER BY t.lgFAMILLEID.lgZONEGEOID.strCODE , t.lgFAMILLEID.strDESCRIPTION")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE)
                            .setParameter(9, lg_USER_ID).setFirstResult(start).setMaxResults(limit)
                            .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS)).getResultList();

                }
            } else {

                lstTInventaireFamille = lecturesEnLot(this.getOdataManager().getEm().createQuery(
                        "SELECT DISTINCT t FROM TInventaireFamille t, TFamille g WHERE t.lgINVENTAIREID.lgINVENTAIREID =?1  AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?3 AND g.lgZONEGEOID.lgZONEGEOID  LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strLIBELLE LIKE ?5  OR g.intEAN13 LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE 5 ) AND t.boolINVENTAIRE = ?6  AND t.strUPDATEDID LIKE ?9 ORDER BY g.strNAME ASC ")
                        .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                        .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                        .setParameter(5, search_value + "%").setParameter(6, search_value + "%")
                        .setParameter(8, boolINVENTAIRE).setParameter(9, lg_USER_ID)
                        .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS)).getResultList();

            }
            // new logger().OCategory.info("Taille liste " + lstTInventaireFamille.size());

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lstTInventaireFamille;
    }

    public List<TInventaireFamille> listTFamilleByInventaire(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, boolean boolINVENTAIRE,
            String lg_USER_ID) {

        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();
        TInventaire OInventaire = null;
        try {

            if (search_value.equalsIgnoreCase("") || search_value == null) {
                search_value = "%%";
            }

            if (!"%%".equals(lg_INVENTAIRE_ID)) {
                OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT t FROM TInventaireFamille t, TFamilleGrossiste g WHERE g.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR g.strCODEARTICLE LIKE ?6 OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 ORDER BY t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE ASC, t.lgFAMILLEID.strDESCRIPTION")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE)
                            .setParameter(9, lg_USER_ID).getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("emplacement")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT t FROM TInventaireFamille t, TFamilleGrossiste g WHERE g.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR g.strCODEARTICLE LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6  OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 GROUP BY t.lgFAMILLEID.lgFAMILLEID ORDER BY t.lgFAMILLEID.lgZONEGEOID.strCODE ASC, t.lgFAMILLEID.strNAME ASC ")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE)
                            .setParameter(9, lg_USER_ID).getResultList();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("grossiste")) {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT t FROM TInventaireFamille t, TFamilleGrossiste g WHERE g.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR g.strCODEARTICLE LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 GROUP BY t.lgFAMILLEID.lgFAMILLEID ORDER BY t.lgFAMILLEID.lgGROSSISTEID.strCODE ASC, t.lgFAMILLEID.strDESCRIPTION ASC")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE)
                            .setParameter(9, lg_USER_ID).getResultList();
                } else {
                    lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                            "SELECT t FROM TInventaireFamille t, TFamilleGrossiste g WHERE g.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR g.strCODEARTICLE LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 GROUP BY t.lgFAMILLEID.lgFAMILLEID ORDER BY t.lgFAMILLEID.lgZONEGEOID.strCODE , t.lgFAMILLEID.strDESCRIPTION")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE)
                            .setParameter(9, lg_USER_ID).getResultList();

                }
            } else {
                /*
                 * lstTInventaireFamille = this.getOdataManager().getEm().
                 * createQuery("SELECT t FROM TInventaireFamille t, TFamilleGrossiste g WHERE g.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.strDESCRIPTION LIKE ?5 OR t.intCIP LIKE ?6 OR g.strCODEARTICLE LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6) AND t.boolINVENTAIRE = ?8 GROUP BY t.lgFAMILLEID.lgFAMILLEID ORDER BY t.strDESCRIPTION ASC"
                 * ) .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID).setParameter(3,
                 * lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID).setParameter(5, search_value +
                 * "%").setParameter(6, search_value + "%").setParameter(8, boolINVENTAIRE).getResultList();
                 */
                lstTInventaireFamille = this.getOdataManager().getEm().createQuery(
                        "SELECT t FROM TInventaireFamille t, TFamille g WHERE t.lgINVENTAIREID.lgINVENTAIREID =?1  AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?3 AND g.lgZONEGEOID.lgZONEGEOID  LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strLIBELLE LIKE ?5  OR g.intEAN13 LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE 5 ) AND t.boolINVENTAIRE = ?6  AND t.strUPDATEDID LIKE ?9 ORDER BY g.strNAME ASC ")
                        .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                        .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                        .setParameter(5, search_value + "%").setParameter(6, search_value + "%")
                        .setParameter(8, boolINVENTAIRE).setParameter(9, lg_USER_ID).getResultList();

            }
            // new logger().OCategory.info("Taille liste " + lstTInventaireFamille.size());

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lstTInventaireFamille;
    }

    public long getCountByInventaire(String search_value, String lg_INVENTAIRE_ID, String lg_FAMILLEARTICLE_ID,
            String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, boolean boolINVENTAIRE, String lg_USER_ID) {
        long count = 0l;
        TInventaire OInventaire = null;
        try {

            if ("".equals(search_value)) {
                search_value = "%%";
            }
            Object object = 0;
            if (!"%%".equals(lg_INVENTAIRE_ID)) {
                OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {

                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(DISTINCT t) FROM TInventaireFamille t WHERE EXISTS (SELECT 1 FROM TFamilleGrossiste gx WHERE gx.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID) AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR EXISTS (SELECT 1 FROM TFamilleGrossiste gs WHERE gs.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND gs.strCODEARTICLE LIKE ?6) OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE)
                            .setParameter(9, lg_USER_ID)
                            .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS)
                            .getSingleResult();

                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("emplacement")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(DISTINCT t) FROM TInventaireFamille t WHERE EXISTS (SELECT 1 FROM TFamilleGrossiste gx WHERE gx.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID) AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR EXISTS (SELECT 1 FROM TFamilleGrossiste gs WHERE gs.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND gs.strCODEARTICLE LIKE ?6) OR t.lgFAMILLEID.intEAN13 LIKE ?6  OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9 ")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE)
                            .setParameter(9, lg_USER_ID)
                            .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS)
                            .getSingleResult();

                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("grossiste")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(DISTINCT t) FROM TInventaireFamille t WHERE EXISTS (SELECT 1 FROM TFamilleGrossiste gx WHERE gx.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID) AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR EXISTS (SELECT 1 FROM TFamilleGrossiste gs WHERE gs.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND gs.strCODEARTICLE LIKE ?6) OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE)
                            .setParameter(9, lg_USER_ID)
                            .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS)
                            .getSingleResult();

                } else {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(DISTINCT t) FROM TInventaireFamille t WHERE EXISTS (SELECT 1 FROM TFamilleGrossiste gx WHERE gx.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID) AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR EXISTS (SELECT 1 FROM TFamilleGrossiste gs WHERE gs.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND gs.strCODEARTICLE LIKE ?6) OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9 ")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(6, "%" + search_value + "%").setParameter(8, boolINVENTAIRE)
                            .setParameter(9, lg_USER_ID)
                            .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS)
                            .getSingleResult();

                }
            } else {

                object = this.getOdataManager().getEm().createQuery(
                        "SELECT COUNT(DISTINCT t)  FROM TInventaireFamille t, TFamille g WHERE t.lgINVENTAIREID.lgINVENTAIREID =?1  AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?3 AND g.lgZONEGEOID.lgZONEGEOID  LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strLIBELLE LIKE ?5  OR g.intEAN13 LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE 5 ) AND t.boolINVENTAIRE = ?6  AND t.strUPDATEDID LIKE ?9 ")
                        .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                        .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                        .setParameter(5, search_value + "%").setParameter(6, search_value + "%")
                        .setParameter(8, boolINVENTAIRE).setParameter(9, lg_USER_ID)
                        .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS).getSingleResult();

            }
            System.out.println("*****************  object " + object);
            count = Long.valueOf(object + "");

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return count;
    }

    public long getInventaireManquantCount(String search_value, String lg_INVENTAIRE_ID, String lg_FAMILLEARTICLE_ID,
            String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, String lg_USER_ID) {
        Object object = 0;
        long count = 0l;
        TInventaire OInventaire = null;
        try {

            if ("".equals(search_value)) {
                search_value = "%%";
            }

            if (!"%%".equals(lg_INVENTAIRE_ID)) {
                OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille f WHERE f.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND f.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND f.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND f.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (f.strDESCRIPTION LIKE ?5 OR f.intCIP LIKE ?5 OR f.lgGROSSISTEID.strCODE LIKE ?5 OR f.intEAN13 LIKE ?5) AND (t.intNUMBER - t.intNUMBERINIT < ?7) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID ?9")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, 0).setParameter(8, true)
                            .setParameter(9, lg_USER_ID).getSingleResult();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("emplacement")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER - t.intNUMBERINIT < ?7) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID ?9")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, 0).setParameter(8, true)
                            .setParameter(9, lg_USER_ID).getSingleResult();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("grossiste")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER - t.intNUMBERINIT < ?7) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID ?9")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, 0).setParameter(8, true)
                            .setParameter(9, lg_USER_ID).getSingleResult();
                } else {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER - t.intNUMBERINIT < ?7) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID ?9")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, 0).setParameter(8, true)
                            .setParameter(9, lg_USER_ID).getSingleResult();
                }
            } else {
                object = this.getOdataManager().getEm().createQuery(
                        "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER - t.intNUMBERINIT < ?7) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID ?9")
                        .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                        .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                        .setParameter(5, search_value + "%").setParameter(7, 0).setParameter(8, true)
                        .setParameter(9, lg_USER_ID).getSingleResult();
            }
            count = Long.valueOf(object + "");
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }

        return count;

    }

    public long getCountInventaireSurplus(String search_value, String lg_INVENTAIRE_ID, String lg_FAMILLEARTICLE_ID,
            String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, String lg_USER_ID) {
        Object object = 0;
        long count = 0l;
        TInventaire OInventaire = null;
        try {

            if ("".equals(search_value)) {
                search_value = "%%";
            }

            if (!"%%".equals(lg_INVENTAIRE_ID)) {
                OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .getSingleResult();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("emplacement")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9 ")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .getSingleResult();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("grossiste")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g    WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .getSingleResult();
                } else {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .getSingleResult();
                }
            } else {
                object = this.getOdataManager().getEm().createQuery(
                        "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?6 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER != t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9")
                        .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                        .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                        .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                        .getSingleResult();
            }
            count = Long.valueOf(object + "");

        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }

        return count;
    }

    public long getCountEcartInventaireSurplus(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, String lg_USER_ID) {
        Object object = 0;
        long count = 0l;
        TInventaire OInventaire;

        try {

            if ("".equals(search_value)) {
                search_value = "%%";
            }

            if (!lg_INVENTAIRE_ID.equalsIgnoreCase("%%")) {
                OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER <> t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .getSingleResult();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("emplacement")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER <> t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .getSingleResult();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("grossiste")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g    WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER <> t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .getSingleResult();
                } else {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER <> t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                            .getSingleResult();
                }
            } else {
                object = this.getOdataManager().getEm().createQuery(
                        "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE t.lgFAMILLEID.lgFAMILLEID = g.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?6 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER <> t.intNUMBERINIT) AND t.boolINVENTAIRE = ?8  AND t.strUPDATEDID LIKE ?9")
                        .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                        .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                        .setParameter(5, search_value + "%").setParameter(8, true).setParameter(9, lg_USER_ID)
                        .getSingleResult();
            }
            count = Long.valueOf(object + "");
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }

        return count;

    }

    public long getCountAlertInventaire(String search_value, String lg_INVENTAIRE_ID, String lg_FAMILLEARTICLE_ID,
            String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, int int_ALERTE) {
        Object object = 0;
        long count = 0l;
        TInventaire OInventaire = null;

        try {

            if ("".equals(search_value)) {
                search_value = "%%";
            }
            if (!"%%".equals(lg_INVENTAIRE_ID)) {
                OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > ?7) AND t.boolINVENTAIRE = ?8")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, int_ALERTE).setParameter(8, true)
                            .getSingleResult();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("emplacement")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > ?7) AND t.boolINVENTAIRE = ?8")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, int_ALERTE).setParameter(8, true)
                            .getSingleResult();
                } else if (OInventaire.getStrTYPE().equalsIgnoreCase("grossiste")) {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > ?7) AND t.boolINVENTAIRE = ?8")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, int_ALERTE).setParameter(8, true)
                            .getSingleResult();
                } else {
                    object = this.getOdataManager().getEm().createQuery(
                            "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?5 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > ?7) AND t.boolINVENTAIRE = ?8")
                            .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                            .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                            .setParameter(5, search_value + "%").setParameter(7, int_ALERTE).setParameter(8, true)
                            .getSingleResult();
                }
            } else {
                object = this.getOdataManager().getEm().createQuery(
                        "SELECT COUNT(t) FROM TInventaireFamille t, TFamille g WHERE g.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND g.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND g.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND g.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (g.strDESCRIPTION LIKE ?5 OR g.intCIP LIKE ?5 OR g.lgGROSSISTEID.strCODE LIKE ?6 OR g.intEAN13 LIKE ?5) AND (t.intNUMBER > ?7) AND t.boolINVENTAIRE = ?8")
                        .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID)
                        .setParameter(3, lg_ZONE_GEO_ID).setParameter(4, lg_FAMILLEARTICLE_ID)
                        .setParameter(5, search_value + "%").setParameter(6, search_value + "%")
                        .setParameter(7, int_ALERTE).setParameter(8, true).getSingleResult();
            }
            count = Long.valueOf(object + "");
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }

        return count;

    }

    /* tri identique aux listes existantes, selon le type d'inventaire */
    private String buildOrderByInventaire(String lg_INVENTAIRE_ID) {
        String orderBy = "ORDER BY t.lgFAMILLEID.lgZONEGEOID.strCODE ASC, t.lgFAMILLEID.strDESCRIPTION ASC";
        try {
            if (!"%%".equals(lg_INVENTAIRE_ID)) {
                TInventaire OInventaire = this.getOdataManager().getEm().find(TInventaire.class, lg_INVENTAIRE_ID);
                if (OInventaire != null && OInventaire.getStrTYPE().equalsIgnoreCase("famille")) {
                    orderBy = "ORDER BY t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE ASC, t.lgFAMILLEID.strDESCRIPTION ASC";
                } else if (OInventaire != null && OInventaire.getStrTYPE().equalsIgnoreCase("grossiste")) {
                    orderBy = "ORDER BY t.lgFAMILLEID.lgGROSSISTEID.strCODE ASC, t.lgFAMILLEID.strDESCRIPTION ASC";
                }
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
        return orderBy;
    }

    /*
     * clause commune aux listes de l'ecran d'inventaire : memes filtres et champs de recherche que la liste 'Tous'
     * (ws_data_inventaire_famille)
     */
    private static final String INVENTAIRE_LIGNES_WHERE = " FROM TInventaireFamille t, TFamilleGrossiste g WHERE g.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR g.strCODEARTICLE LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9";

    /* clause des listes touche / non touche */
    private static final String INVENTAIRE_TOUCHE_WHERE = INVENTAIRE_LIGNES_WHERE + " AND t.dtUPDATED IS ";

    /*
     * clause du filtre « articles encore negatifs » : la quantite retenue par l'inventaire (int_NUMBER) est negative.
     *
     * A la creation d'une ligne, int_NUMBER vaut le stock machine du moment (int_NUMBER_INIT) ; une ligne non comptee
     * porte donc toujours son stock negatif de depart. La cloture n'ecrit le stock que lorsque int_NUMBER differe de
     * int_NUMBER_INIT : ces articles resteront donc en stock negatif si l'inventaire est cloture en l'etat. Le filtre
     * couvre aussi le cas, plus rare, d'une quantite negative saisie a la main.
     *
     * A la difference des autres listes de l'ecran, celle-ci ne joint PAS TFamilleGrossiste. Cette jointure ecarte les
     * articles qui n'ont aucune ligne dans t_famille_grossiste, et ce sont justement eux qui concentrent les stocks
     * negatifs : sur la base de reference, 11 des 14 lignes negatives disparaissaient ainsi. Un filtre cense montrer ce
     * qui restera negatif ne peut pas en taire les trois quarts. Le code article grossiste reste interrogeable par la
     * recherche, via un EXISTS qui n'ecarte aucune ligne.
     */
    private static final String INVENTAIRE_NEGATIF_WHERE = " FROM TInventaireFamille t WHERE t.lgINVENTAIREID.lgINVENTAIREID LIKE ?1 AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID LIKE ?2 AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID LIKE ?3 AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID LIKE ?4 AND (t.lgFAMILLEID.strDESCRIPTION LIKE ?6 OR t.lgFAMILLEID.intCIP LIKE ?6 OR t.lgFAMILLEID.intEAN13 LIKE ?6 OR t.lgFAMILLEID.lgZONEGEOID.strCODE LIKE ?6 OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strCODEFAMILLE LIKE ?6 OR EXISTS (SELECT 1 FROM TFamilleGrossiste g WHERE g.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID AND g.strCODEARTICLE LIKE ?6)) AND t.boolINVENTAIRE = ?8 AND t.strUPDATEDID LIKE ?9 AND t.intNUMBER < 0";

    // liste des lignes touchees (dt_UPDATED renseigne) ou non touchees d'un inventaire
    public List<TInventaireFamille> listInventaireTouche(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, boolean touche, int start,
            int limit, String lg_USER_ID) {
        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();
        try {
            if (search_value == null || "".equals(search_value)) {
                search_value = "%%";
            }
            String jpql = "SELECT DISTINCT t" + INVENTAIRE_TOUCHE_WHERE + (touche ? "NOT NULL " : "NULL ")
                    + buildOrderByInventaire(lg_INVENTAIRE_ID);
            lstTInventaireFamille = this.getOdataManager().getEm().createQuery(jpql).setParameter(1, lg_INVENTAIRE_ID)
                    .setParameter(2, lg_GROSSISTE_ID).setParameter(3, lg_ZONE_GEO_ID)
                    .setParameter(4, lg_FAMILLEARTICLE_ID).setParameter(6, "%" + search_value + "%")
                    .setParameter(8, true).setParameter(9, lg_USER_ID).setFirstResult(start).setMaxResults(limit)
                    .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS).getResultList();
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lstTInventaireFamille;
    }

    public long getCountInventaireTouche(String search_value, String lg_INVENTAIRE_ID, String lg_FAMILLEARTICLE_ID,
            String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, boolean touche, String lg_USER_ID) {
        long count = 0l;
        try {
            if (search_value == null || "".equals(search_value)) {
                search_value = "%%";
            }
            String jpql = "SELECT COUNT(DISTINCT t)" + INVENTAIRE_TOUCHE_WHERE + (touche ? "NOT NULL " : "NULL ");
            Object object = this.getOdataManager().getEm().createQuery(jpql).setParameter(1, lg_INVENTAIRE_ID)
                    .setParameter(2, lg_GROSSISTE_ID).setParameter(3, lg_ZONE_GEO_ID)
                    .setParameter(4, lg_FAMILLEARTICLE_ID).setParameter(6, "%" + search_value + "%")
                    .setParameter(8, true).setParameter(9, lg_USER_ID)
                    .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS).getSingleResult();
            count = Long.valueOf(object + "");
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return count;
    }
    // fin liste des lignes touchees / non touchees

    // liste des lignes dont la quantite retenue est encore negative
    public List<TInventaireFamille> listInventaireNegatif(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, int start, int limit,
            String lg_USER_ID) {
        List<TInventaireFamille> lstTInventaireFamille = new ArrayList<>();
        try {
            if (search_value == null || "".equals(search_value)) {
                search_value = "%%";
            }
            // Sans jointure fan-out, DISTINCT est inutile.
            String jpql = "SELECT t" + INVENTAIRE_NEGATIF_WHERE + " " + buildOrderByInventaire(lg_INVENTAIRE_ID);
            lstTInventaireFamille = this.getOdataManager().getEm().createQuery(jpql).setParameter(1, lg_INVENTAIRE_ID)
                    .setParameter(2, lg_GROSSISTE_ID).setParameter(3, lg_ZONE_GEO_ID)
                    .setParameter(4, lg_FAMILLEARTICLE_ID).setParameter(6, "%" + search_value + "%")
                    .setParameter(8, true).setParameter(9, lg_USER_ID).setFirstResult(start).setMaxResults(limit)
                    .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS).getResultList();
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lstTInventaireFamille;
    }

    public long getCountInventaireNegatif(String search_value, String lg_INVENTAIRE_ID, String lg_FAMILLEARTICLE_ID,
            String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, String lg_USER_ID) {
        long count = 0l;
        try {
            if (search_value == null || "".equals(search_value)) {
                search_value = "%%";
            }
            String jpql = "SELECT COUNT(t)" + INVENTAIRE_NEGATIF_WHERE;
            Object object = this.getOdataManager().getEm().createQuery(jpql).setParameter(1, lg_INVENTAIRE_ID)
                    .setParameter(2, lg_GROSSISTE_ID).setParameter(3, lg_ZONE_GEO_ID)
                    .setParameter(4, lg_FAMILLEARTICLE_ID).setParameter(6, "%" + search_value + "%")
                    .setParameter(8, true).setParameter(9, lg_USER_ID)
                    .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS).getSingleResult();
            count = Long.valueOf(object + "");
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return count;
    }
    // fin liste des lignes encore negatives

    /*
     * Plan du 08/11, point 17 : lignes dont le prix d'achat (PAF de la fiche) depasse le prix de vente. Memes criteres
     * que les autres filtres (inventaire, grossiste, emplacement, famille, recherche, utilisateur, lignes incluses) ;
     * les prix sont lus sur la fiche produit au moment de l'affichage : un prix corrige fait sortir la ligne.
     */
    private static final String INVENTAIRE_PRIX_ACHAT_SUP_WHERE = INVENTAIRE_NEGATIF_WHERE.replace(
            "AND t.intNUMBER < 0", "AND COALESCE(t.lgFAMILLEID.intPAF, 0) > COALESCE(t.lgFAMILLEID.intPRICE, 0)");

    public List<TInventaireFamille> listInventairePrixAchatSup(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, int start, int limit,
            String lg_USER_ID) {
        List<TInventaireFamille> lignes = new ArrayList<>();
        try {
            String recherche = search_value == null || "".equals(search_value) ? "%%" : search_value;
            String jpql = "SELECT t" + INVENTAIRE_PRIX_ACHAT_SUP_WHERE + " " + buildOrderByInventaire(lg_INVENTAIRE_ID);
            lignes = this.getOdataManager().getEm().createQuery(jpql).setParameter(1, lg_INVENTAIRE_ID)
                    .setParameter(2, lg_GROSSISTE_ID).setParameter(3, lg_ZONE_GEO_ID)
                    .setParameter(4, lg_FAMILLEARTICLE_ID).setParameter(6, "%" + recherche + "%").setParameter(8, true)
                    .setParameter(9, lg_USER_ID).setFirstResult(start).setMaxResults(limit)
                    .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS).getResultList();
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lignes;
    }

    public long getCountInventairePrixAchatSup(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, String lg_USER_ID) {
        long count = 0L;
        try {
            String recherche = search_value == null || "".equals(search_value) ? "%%" : search_value;
            Object object = this.getOdataManager().getEm()
                    .createQuery("SELECT COUNT(t)" + INVENTAIRE_PRIX_ACHAT_SUP_WHERE).setParameter(1, lg_INVENTAIRE_ID)
                    .setParameter(2, lg_GROSSISTE_ID).setParameter(3, lg_ZONE_GEO_ID)
                    .setParameter(4, lg_FAMILLEARTICLE_ID).setParameter(6, "%" + recherche + "%").setParameter(8, true)
                    .setParameter(9, lg_USER_ID)
                    .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS).getSingleResult();
            count = Long.valueOf(object + "");
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return count;
    }
    // fin liste des lignes au prix d'achat superieur au prix de vente

    /*
     * Retour du 13/12 : lignes portant un commentaire (correction a faire). Memes criteres que les autres filtres ; la
     * liste sert a l'ecran (filtre « Lignes commentées ») et a l'edition des commentaires (meme requete, meme ordre).
     */
    private static final String INVENTAIRE_COMMENTE_WHERE = INVENTAIRE_NEGATIF_WHERE.replace("AND t.intNUMBER < 0",
            "AND t.strCOMMENTAIRE IS NOT NULL AND t.strCOMMENTAIRE <> ''");

    public List<TInventaireFamille> listInventaireCommente(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, int start, int limit,
            String lg_USER_ID) {
        List<TInventaireFamille> lignes = new ArrayList<>();
        try {
            String recherche = search_value == null || "".equals(search_value) ? "%%" : search_value;
            String jpql = "SELECT t" + INVENTAIRE_COMMENTE_WHERE + " " + buildOrderByInventaire(lg_INVENTAIRE_ID);
            lignes = this.getOdataManager().getEm().createQuery(jpql).setParameter(1, lg_INVENTAIRE_ID)
                    .setParameter(2, lg_GROSSISTE_ID).setParameter(3, lg_ZONE_GEO_ID)
                    .setParameter(4, lg_FAMILLEARTICLE_ID).setParameter(6, "%" + recherche + "%").setParameter(8, true)
                    .setParameter(9, lg_USER_ID).setFirstResult(start).setMaxResults(limit)
                    .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS).getResultList();
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lignes;
    }

    public long getCountInventaireCommente(String search_value, String lg_INVENTAIRE_ID, String lg_FAMILLEARTICLE_ID,
            String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, String lg_USER_ID) {
        long count = 0L;
        try {
            String recherche = search_value == null || "".equals(search_value) ? "%%" : search_value;
            Object object = this.getOdataManager().getEm().createQuery("SELECT COUNT(t)" + INVENTAIRE_COMMENTE_WHERE)
                    .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID).setParameter(3, lg_ZONE_GEO_ID)
                    .setParameter(4, lg_FAMILLEARTICLE_ID).setParameter(6, "%" + recherche + "%").setParameter(8, true)
                    .setParameter(9, lg_USER_ID)
                    .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS).getSingleResult();
            count = Long.valueOf(object + "");
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return count;
    }
    // fin liste des lignes commentees

    /*
     * Plan du 09/11, point 12 : produits de l'inventaire vendus depuis sa creation. Une vente compte si elle est
     * encaissee (is_Closed), non annulee, de montant positif (la contre-ecriture d'une annulation est negative), faite
     * sur l'emplacement de l'inventaire, et encaissee a partir de la date de creation de l'inventaire. Memes criteres
     * que les autres filtres (inventaire, grossiste, emplacement, famille, recherche, utilisateur, lignes incluses).
     */
    static final String VENTE_APRES_INVENTAIRE = "d.lgPREENREGISTREMENTID.strSTATUT = 'is_Closed'"
            + " AND d.lgPREENREGISTREMENTID.bISCANCEL = FALSE AND d.lgPREENREGISTREMENTID.intPRICE > 0"
            + " AND d.lgPREENREGISTREMENTID.dtUPDATED >= t.lgINVENTAIREID.dtCREATED"
            + " AND d.lgPREENREGISTREMENTID.lgUSERID.lgEMPLACEMENTID.lgEMPLACEMENTID"
            + " = t.lgINVENTAIREID.lgEMPLACEMENTID.lgEMPLACEMENTID";
    private static final String INVENTAIRE_VENDUS_APRES_WHERE = INVENTAIRE_NEGATIF_WHERE.replace("AND t.intNUMBER < 0",
            "AND EXISTS (SELECT 1 FROM TPreenregistrementDetail d WHERE d.lgFAMILLEID.lgFAMILLEID"
                    + " = t.lgFAMILLEID.lgFAMILLEID AND " + VENTE_APRES_INVENTAIRE + ")");

    /*
     * Plan du 19/11, point 4 : la sous-requete ne depend plus de chaque ligne. Les produits vendus depuis la creation
     * de l'inventaire, sur son emplacement, sont lus UNE fois (index sur la date de la vente) ; avant, un EXISTS
     * correle relisait toutes les ventes de chaque produit de l'inventaire, pour le compte puis pour la liste (3 s pour
     * un inventaire de 5 000 lignes sans aucune vente). Meme regle (VENTE_APRES_INVENTAIRE), memes lignes.
     */
    static final String PRODUITS_VENDUS_DEPUIS = "SELECT d.lgFAMILLEID.lgFAMILLEID FROM TPreenregistrementDetail d"
            + " WHERE d.lgPREENREGISTREMENTID.strSTATUT = 'is_Closed'"
            + " AND d.lgPREENREGISTREMENTID.bISCANCEL = FALSE AND d.lgPREENREGISTREMENTID.intPRICE > 0"
            + " AND d.lgPREENREGISTREMENTID.dtUPDATED >= ?10"
            + " AND d.lgPREENREGISTREMENTID.lgUSERID.lgEMPLACEMENTID.lgEMPLACEMENTID = ?11";
    private static final String INVENTAIRE_VENDUS_DEPUIS_WHERE = INVENTAIRE_NEGATIF_WHERE.replace("AND t.intNUMBER < 0",
            "AND t.lgFAMILLEID.lgFAMILLEID IN (" + PRODUITS_VENDUS_DEPUIS + ")");

    /** Inventaire du filtre (date de creation, emplacement), ou null : on garde alors l'ancienne requete. */
    private dal.TInventaire inventaireDuFiltre(String lg_INVENTAIRE_ID) {
        try {
            dal.TInventaire inv = lg_INVENTAIRE_ID == null ? null
                    : this.getOdataManager().getEm().find(dal.TInventaire.class, lg_INVENTAIRE_ID);
            return inv != null && inv.getDtCREATED() != null && inv.getLgEMPLACEMENTID() != null ? inv : null;
        } catch (Exception e) {
            return null;
        }
    }

    private javax.persistence.Query requeteVendusApres(String debut, String lg_INVENTAIRE_ID, String search_value,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, String lg_USER_ID, String fin) {
        String recherche = search_value == null || "".equals(search_value) ? "%%" : search_value;
        dal.TInventaire inv = inventaireDuFiltre(lg_INVENTAIRE_ID);
        javax.persistence.Query query = this.getOdataManager().getEm()
                .createQuery(
                        debut + (inv != null ? INVENTAIRE_VENDUS_DEPUIS_WHERE : INVENTAIRE_VENDUS_APRES_WHERE) + fin)
                .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, lg_GROSSISTE_ID).setParameter(3, lg_ZONE_GEO_ID)
                .setParameter(4, lg_FAMILLEARTICLE_ID).setParameter(6, "%" + recherche + "%").setParameter(8, true)
                .setParameter(9, lg_USER_ID).setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS);
        if (inv != null) {
            query.setParameter(10, inv.getDtCREATED()).setParameter(11, inv.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        }
        return query;
    }

    public List<TInventaireFamille> listInventaireVendusApres(String search_value, String lg_INVENTAIRE_ID,
            String lg_FAMILLEARTICLE_ID, String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, int start, int limit,
            String lg_USER_ID) {
        List<TInventaireFamille> lignes = new ArrayList<>();
        try {
            lignes = requeteVendusApres("SELECT t", lg_INVENTAIRE_ID, search_value, lg_FAMILLEARTICLE_ID,
                    lg_ZONE_GEO_ID, lg_GROSSISTE_ID, lg_USER_ID, " " + buildOrderByInventaire(lg_INVENTAIRE_ID))
                            .setFirstResult(start).setMaxResults(limit).getResultList();
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return lignes;
    }

    public long getCountInventaireVendusApres(String search_value, String lg_INVENTAIRE_ID, String lg_FAMILLEARTICLE_ID,
            String lg_ZONE_GEO_ID, String lg_GROSSISTE_ID, String lg_USER_ID) {
        long count = 0L;
        try {
            Object object = requeteVendusApres("SELECT COUNT(t)", lg_INVENTAIRE_ID, search_value, lg_FAMILLEARTICLE_ID,
                    lg_ZONE_GEO_ID, lg_GROSSISTE_ID, lg_USER_ID, "").getSingleResult();
            count = Long.valueOf(object + "");
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return count;
    }

    /**
     * Quantite vendue depuis la creation de l'inventaire, par ligne d'inventaire (meme regle que le filtre). Une ligne
     * sans vente n'est pas dans la table rendue.
     */
    public Map<Long, Long> quantitesVenduesApres(List<TInventaireFamille> lignes) {
        Map<Long, Long> quantites = new HashMap<>();
        if (lignes == null || lignes.isEmpty()) {
            return quantites;
        }
        List<Long> ids = new ArrayList<>();
        for (TInventaireFamille l : lignes) {
            ids.add(l.getLgINVENTAIREFAMILLEID());
        }
        try {
            List<Object[]> res = this.getOdataManager().getEm().createQuery(
                    "SELECT t.lgINVENTAIREFAMILLEID, SUM(d.intQUANTITY) FROM TInventaireFamille t, TPreenregistrementDetail d"
                            + " WHERE t.lgINVENTAIREFAMILLEID IN :ids AND d.lgFAMILLEID.lgFAMILLEID = t.lgFAMILLEID.lgFAMILLEID"
                            + " AND " + VENTE_APRES_INVENTAIRE + " GROUP BY t.lgINVENTAIREFAMILLEID",
                    Object[].class).setParameter("ids", ids)
                    .setHint("javax.persistence.cache.retrieveMode", CacheRetrieveMode.BYPASS).getResultList();
            for (Object[] r : res) {
                quantites.put(((Number) r[0]).longValue(), r[1] == null ? 0L : ((Number) r[1]).longValue());
            }
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return quantites;
    }
    // fin liste des lignes vendues apres la creation de l'inventaire

    /*
     * 'Check EMPLACEMENT' : etat d'avancement du comptage par emplacement (zone geographique) pour un inventaire, sur
     * les seules lignes incluses (bool_INVENTAIRE = true). Regles : aucune ligne touchee -> Non fait ; toutes touchees
     * -> Termine ; sinon -> En cours. Un emplacement sans aucune ligne dans l'inventaire n'apparait pas (il ne peut pas
     * etre compte).
     */
    public JSONArray listCheckEmplacement(String lg_INVENTAIRE_ID) {
        JSONArray arrayObj = new JSONArray();
        try {
            List<Object[]> list = this.getOdataManager().getEm()
                    .createNativeQuery(
                            "SELECT z.str_CODE, z.str_LIBELLEE, COUNT(t.lg_INVENTAIRE_FAMILLE_ID) AS int_TOTAL, "
                                    + "SUM(CASE WHEN t.dt_UPDATED IS NOT NULL THEN 1 ELSE 0 END) AS int_TOUCHES "
                                    + "FROM t_inventaire_famille t "
                                    + "INNER JOIN t_famille f ON f.lg_FAMILLE_ID = t.lg_FAMILLE_ID "
                                    + "INNER JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID "
                                    + "WHERE t.lg_INVENTAIRE_ID = ?1 AND t.bool_INVENTAIRE = TRUE "
                                    + "GROUP BY z.lg_ZONE_GEO_ID, z.str_CODE, z.str_LIBELLEE ORDER BY z.str_CODE ASC")
                    .setParameter(1, lg_INVENTAIRE_ID).getResultList();
            for (Object[] row : list) {
                long total = Long.valueOf(row[2] + "");
                long touches = Long.valueOf(row[3] + "");
                String statut;
                if (touches == 0) {
                    statut = "Non fait";
                } else if (touches >= total) {
                    statut = "Terminé";
                } else {
                    statut = "En cours";
                }
                JSONObject json = new JSONObject();
                json.put("str_CODE", row[0] + "");
                json.put("str_LIBELLEE", row[1] + "");
                json.put("int_TOTAL", total);
                json.put("int_TOUCHES", touches);
                json.put("int_RESTANT", total - touches);
                json.put("str_STATUT", statut);
                arrayObj.put(json);
            }
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return arrayObj;
    }

    /*
     * Produits non encore comptes d'un emplacement de l'inventaire : meme regle que la colonne 'Restants' du check
     * (dt_UPDATED IS NULL sur les lignes incluses). Lecture seule ; code CIP, nom, prix d'achat et prix de vente.
     */
    public JSONArray listCheckEmplacementRestants(String lg_INVENTAIRE_ID, String str_CODE_EMPLACEMENT) {
        JSONArray arrayObj = new JSONArray();
        try {
            List<Object[]> list = this.getOdataManager().getEm()
                    .createNativeQuery(
                            "SELECT f.int_CIP, f.str_NAME, f.int_PAF, f.int_PRICE " + "FROM t_inventaire_famille t "
                                    + "INNER JOIN t_famille f ON f.lg_FAMILLE_ID = t.lg_FAMILLE_ID "
                                    + "INNER JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID "
                                    + "WHERE t.lg_INVENTAIRE_ID = ?1 AND t.bool_INVENTAIRE = TRUE "
                                    + "AND t.dt_UPDATED IS NULL AND z.str_CODE = ?2 ORDER BY f.str_NAME ASC")
                    .setParameter(1, lg_INVENTAIRE_ID).setParameter(2, str_CODE_EMPLACEMENT).getResultList();
            for (Object[] row : list) {
                JSONObject json = new JSONObject();
                json.put("str_CIP", row[0] + "");
                json.put("str_NAME", row[1] + "");
                json.put("int_PAF", row[2] == null ? 0 : Long.valueOf(row[2] + ""));
                json.put("int_PRICE", row[3] == null ? 0 : Long.valueOf(row[3] + ""));
                arrayObj.put(json);
            }
        } catch (Exception e) {
            e.printStackTrace();
            this.setMessage(commonparameter.PROCESS_FAILED);
        }
        return arrayObj;
    }
    // fin 'Check EMPLACEMENT'

    // recuperation du dernier inventaire
    public TInventaire getLastInventaire(String str_STATUT) {
        TInventaire OTInventaire = null;
        try {
            OTInventaire = (TInventaire) this.getOdataManager().getEm()
                    .createQuery("SELECT t FROM TInventaire t WHERE t.strSTATUT = ?1 ORDER BY t.dtUPDATED DESC")
                    .setParameter(1, str_STATUT).setMaxResults(1).getSingleResult();
        } catch (Exception e) {
            e.printStackTrace();
        }
        return OTInventaire;
    }
    // fin recuperation du dernier inventaire

    public boolean updateInventairedetail(String lstInventairedetail, String lg_USER_ID) {
        boolean result = false;
        int totalUpdate = 0;
        TInventaireFamille OTInventaireFamille = null;
        JSONObject jsonObject = null;
        try {
            JSONArray jsonArray = new JSONArray(lstInventairedetail);
            new logger().OCategory.info("taille de la liste:" + jsonArray.length());
            for (int i = 0; i < jsonArray.length(); i++) {
                jsonObject = jsonArray.getJSONObject(i);
                new logger().OCategory.info("element " + i + ":" + jsonObject.getString("lg_INVENTAIREDETAIL_ID"));
                OTInventaireFamille = this.getOdataManager().getEm().find(TInventaireFamille.class,
                        Long.parseLong(jsonObject.getString("lg_INVENTAIREDETAIL_ID")));
                if (this.updateInventairedetail(OTInventaireFamille, jsonObject.getInt("int_QUANTITY"), lg_USER_ID)) {
                    totalUpdate++;
                }
            }
            if (totalUpdate == jsonArray.length()) {
                this.buildSuccesTraceMessage("Mise a jour effectuee avec succes");
                result = true;
            } else {
                this.buildErrorTraceMessage(totalUpdate + "/" + jsonArray.length() + " produit(s) mise à jour");
            }
        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de mise à jour de la ligne d'inventaire");
        }
        return result;
    }

    public boolean updateInventairedetail(TInventaireFamille OTInventaireFamille, int int_QUANTITY, String lg_USER_ID) {
        boolean result = false;

        try {
            if (OTInventaireFamille == null) {
                this.buildErrorTraceMessage("Echec de mise à jour. Ligne de produit inexistant");
                return result;
            }
            OTInventaireFamille.setIntNUMBER(int_QUANTITY);
            OTInventaireFamille.setDtUPDATED(new Date());
            OTInventaireFamille.setStrUPDATEDID(lg_USER_ID);
            if (this.persiste(OTInventaireFamille)) {
                this.buildSuccesTraceMessage("Ligne d'inventaire mise à jour avec succès");
                result = true;
            } else {
                this.buildErrorTraceMessage("Echec de mise à jour de la ligne d'inventaire");
            }
        } catch (Exception e) {
            e.printStackTrace();
            this.buildErrorTraceMessage("Echec de mise à jour de la ligne d'inventaire");
        }
        return result;
    }
}
