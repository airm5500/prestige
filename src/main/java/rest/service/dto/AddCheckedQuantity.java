package rest.service.dto;

import javax.validation.constraints.NotNull;

/**
 *
 * @author koben
 */
public class AddCheckedQuantity {

    @NotNull
    private String id;
    private boolean checked;
    private Integer checkedQuantity;
    /** Demande 88 : appareil qui ecrit, le meme que celui de la reservation du BL ; facultatif. */
    private String appareil;

    public String getAppareil() {
        return appareil;
    }

    public void setAppareil(String appareil) {
        this.appareil = appareil;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public boolean isChecked() {
        return checked;
    }

    public void setChecked(boolean checked) {
        this.checked = checked;
    }

    public Integer getCheckedQuantity() {
        return checkedQuantity;
    }

    public void setCheckedQuantity(Integer checkedQuantity) {
        this.checkedQuantity = checkedQuantity;
    }

}
